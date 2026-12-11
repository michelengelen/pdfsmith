/**
 * The images of a render: each `src` loads one time, with four requests at the same time and with
 * limits. The module reads the type and the size of a PNG or JPEG file from its bytes, and it
 * checks the data that `pdfkit` decodes.
 */
import { PDFSmithError } from './PDFSmithError';

/** The value that the option `resolveImage` gives for one `src`. `null` skips the image. */
export type PDFImageResult = Blob | ArrayBuffer | Uint8Array | null;

/** The second argument of the option `resolveImage`: the signal of the render, or `undefined`. */
export interface PDFImageContext {
  readonly signal: AbortSignal | undefined;
}

/** The options of the render that the load of the images reads. */
export interface PDFImageSettings {
  readonly resolveImage:
    | ((src: string, context: PDFImageContext) => PDFImageResult | Promise<PDFImageResult>)
    | undefined;
  readonly onImageError: ((src: string, error: unknown) => void) | undefined;
  readonly signal: AbortSignal | undefined;
}

/** A file that loaded and passed the checks. */
export interface PDFLoadedImage {
  readonly type: 'png' | 'jpeg';
  readonly width: number;
  readonly height: number;
  readonly data: Uint8Array;
}

/** The most images that one render loads. */
export const MAX_IMAGES = 500;

/** The largest image file: 20 MB. */
export const MAX_IMAGE_SIZE = 20 * 1024 * 1024;

/** The most image bytes in one file: 200 MB. */
export const MAX_TOTAL_SIZE = 200 * 1024 * 1024;

/** The most pixels of one image. `pdfkit` decodes a PNG with transparency in memory. */
export const MAX_PIXELS = 25_000_000;

/** The longest side of one image in pixels. */
export const MAX_SIDE = 20_000;

/** The most requests at the same time. */
const CONCURRENCY = 4;

const warned = new Set<string>();

/** Writes a warning one time, outside a production build. */
function warnOnce(message: string): void {
  const env = (globalThis as { process?: { env?: { NODE_ENV?: string } } }).process?.env;
  if (env?.NODE_ENV !== 'production' && !warned.has(message)) {
    warned.add(message);
    console.warn(message);
  }
}

/** The bits of each pixel for each color type of PNG, for each bit depth that the type permits. */
const PNG_CHANNELS: ReadonlyMap<number, number> = new Map([
  [0, 1],
  [2, 3],
  [3, 1],
  [4, 2],
  [6, 4],
]);

const PNG_DEPTHS: ReadonlyMap<number, readonly number[]> = new Map([
  [0, [1, 2, 4, 8, 16]],
  [2, [8, 16]],
  [3, [1, 2, 4, 8]],
  [4, [8, 16]],
  [6, [8, 16]],
]);

/** The passes of an interlaced PNG file: the start and the step of the columns and of the rows. */
const ADAM7: readonly (readonly [number, number, number, number])[] = [
  [0, 8, 0, 8],
  [4, 8, 0, 8],
  [0, 4, 4, 8],
  [2, 4, 0, 4],
  [0, 2, 2, 4],
  [1, 2, 0, 2],
  [0, 1, 1, 2],
];

/** The result of the load of one `src`. */
type LoadResult = { readonly image: PDFLoadedImage } | { readonly error: unknown };

/** A PNG or JPEG file with its size, before the check of its data. */
interface ImageHeader {
  readonly type: 'png' | 'jpeg';
  readonly width: number;
  readonly height: number;
  /** The rows of the data of each pass of a PNG file, with their bytes, for the check. */
  readonly rows: readonly (readonly [number, number])[];
  /** The data chunks of a PNG file. */
  readonly chunks: readonly Uint8Array[];
}

export function notImage(): PDFSmithError {
  return new PDFSmithError(
    'An image of the document is not a PNG or JPEG file that the render can read. ' +
      'The file gets the alternative text of the image in a frame in its place. ' +
      'Convert the image to PNG or JPEG in the option `resolveImage`, for example with a canvas.',
    'image',
  );
}

function tooLarge(): PDFSmithError {
  return new PDFSmithError(
    'An image of the document is larger than 20 MB or than 25,000,000 pixels. ' +
      'The render limits the size of one image, so the file gets the alternative text of the image in a frame in its place. ' +
      'Make the image smaller in the option `resolveImage`.',
    'image',
  );
}

function noImage(): PDFSmithError {
  return new PDFSmithError(
    'The render got no image for an image of the document. ' +
      'The file gets the alternative text of the image in a frame in its place. ' +
      'Make the option `resolveImage` return the bytes of the image, or ignore this error to skip the image.',
    'image',
  );
}

/** The size of a JPEG file from its first frame header, or `null`. */
function jpegHeader(bytes: Uint8Array, view: DataView): ImageHeader | null {
  let i = 2;
  while (i + 9 <= bytes.length && bytes[i] === 0xff) {
    const marker = bytes[i + 1];
    if (marker === 0xff) {
      // A fill byte.
      i += 1;
    } else if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      // A marker without a segment.
      i += 2;
    } else if (marker === 0xd9 || marker === 0xda) {
      // The end of the image, or the start of the scan: no frame header before it.
      return null;
    } else if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4) {
      // `pdfkit` also reads the markers 0xC8 and 0xCC as a frame header, so this check does too.
      const components = bytes[i + 9];
      // `pdfkit` writes 8 bits for each component, for 1, 3, or 4 components.
      if (bytes[i + 4] !== 8 || (components !== 1 && components !== 3 && components !== 4)) {
        return null;
      }
      return {
        type: 'jpeg',
        width: view.getUint16(i + 7),
        height: view.getUint16(i + 5),
        rows: [],
        chunks: [],
      };
    } else {
      const size = view.getUint16(i + 2);
      if (size < 2) {
        return null;
      }
      i += 2 + size;
    }
  }
  return null;
}

/** The header and the data chunks of a PNG file, or `null`. */
function pngHeader(bytes: Uint8Array, view: DataView): ImageHeader | null {
  if (bytes.length < 33 || view.getUint32(12) !== 0x49484452 || view.getUint32(8) !== 13) {
    return null;
  }
  const width = view.getUint32(16);
  const height = view.getUint32(20);
  const depth = bytes[24];
  const color = bytes[25];
  const interlace = bytes[28];
  if (
    PNG_DEPTHS.get(color)?.includes(depth) !== true ||
    bytes[26] !== 0 ||
    bytes[27] !== 0 ||
    interlace > 1
  ) {
    return null;
  }
  const chunks: Uint8Array[] = [];
  let palette = false;
  for (let i = 33; i + 12 <= bytes.length;) {
    const length = view.getUint32(i);
    const type = view.getUint32(i + 4);
    if (length > bytes.length - i - 12) {
      return null;
    }
    if (type === 0x49444154) {
      chunks.push(bytes.subarray(i + 8, i + 8 + length));
    } else if (
      type === 0x49484452 ||
      type === 0x6163544c ||
      type === 0x6663544c ||
      type === 0x66644154
    ) {
      // A second `IHDR` changes the size that `pdfkit` reads, and `acTL`, `fcTL`, and `fdAT`
      // change the data that it reads.
      return null;
    } else if (type === 0x504c5445) {
      palette = true;
    } else if (type === 0x49454e44) {
      break;
    }
    i += 12 + length;
  }
  if (chunks.length === 0 || (color === 3 && !palette)) {
    return null;
  }
  const bits = depth * PNG_CHANNELS.get(color)!;
  const rows: [number, number][] = [];
  const passes = interlace === 1 ? ADAM7 : [[0, 1, 0, 1] as const];
  for (const [x0, dx, y0, dy] of passes) {
    const columns = Math.ceil(Math.max(0, width - x0) / dx);
    const count = Math.ceil(Math.max(0, height - y0) / dy);
    if (columns > 0 && count > 0) {
      rows.push([count, 1 + Math.ceil((columns * bits) / 8)]);
    }
  }
  return { type: 'png', width, height, rows, chunks };
}

/** The type and the size of a PNG or JPEG file, or `null`. */
function readHeader(bytes: Uint8Array): ImageHeader | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  if (bytes.length >= 8 && view.getUint32(0) === 0x89504e47 && view.getUint32(4) === 0x0d0a1a0a) {
    return pngHeader(bytes, view);
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return jpegHeader(bytes, view);
  }
  return null;
}

/**
 * Whether the data of a PNG file inflates to its rows, each with a filter byte from 0 to 4.
 * `pdfkit` decodes the data of a file with transparency in the draw, and a broken file there
 * would break the PDF file. The check reads the data in a stream and keeps no copy.
 */
async function checkPNGData(header: ImageHeader): Promise<boolean> {
  const stream = new ReadableStream<Uint8Array<ArrayBuffer>>({
    start(controller) {
      for (const chunk of header.chunks) {
        controller.enqueue(chunk as Uint8Array<ArrayBuffer>);
      }
      controller.close();
    },
  }).pipeThrough(new DecompressionStream('deflate'));
  const reader = stream.getReader();
  let pass = 0;
  let row = 0;
  // The offset of the next filter byte in the output.
  let next = 0;
  let offset = 0;
  try {
    for (;;) {
      // eslint-disable-next-line no-await-in-loop -- The chunks of a stream come one after the other.
      const chunk = await reader.read();
      if (chunk.done) {
        return pass >= header.rows.length;
      }
      const data = chunk.value;
      while (pass < header.rows.length && next < offset + data.length) {
        if (data[next - offset] > 4) {
          reader.cancel().catch(() => {});
          return false;
        }
        const [count, bytes] = header.rows[pass];
        next += bytes;
        row += 1;
        if (row === count) {
          pass += 1;
          row = 0;
        }
      }
      offset += data.length;
      if (pass >= header.rows.length) {
        // The rows are complete: the rest of the data does not matter.
        reader.cancel().catch(() => {});
        return true;
      }
    }
  } catch {
    return false;
  }
}

/**
 * Returns the type and the size of a PNG or JPEG file that the render can draw, or `null`. The
 * function rejects with the error of the limits for a file above them.
 */
export async function checkImage(bytes: Uint8Array): Promise<PDFLoadedImage | null> {
  const header = readHeader(bytes);
  if (header === null || header.width === 0 || header.height === 0) {
    return null;
  }
  if (
    header.width > MAX_SIDE ||
    header.height > MAX_SIDE ||
    header.width * header.height > MAX_PIXELS
  ) {
    throw tooLarge();
  }
  if (header.type === 'png' && !(await checkPNGData(header))) {
    return null;
  }
  return { type: header.type, width: header.width, height: header.height, data: bytes };
}

/** Reads a `Blob`. The `Blob` of jsdom has no `arrayBuffer()`. */
function blobBytes(blob: Blob): Promise<ArrayBuffer> {
  if (typeof blob.arrayBuffer === 'function') {
    return blob.arrayBuffer();
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });
}

/**
 * The default of the option `resolveImage` in a browser: a request without a referrer. It
 * reads 20 MB at most.
 */
async function fetchImage(src: string, { signal }: PDFImageContext): Promise<Uint8Array> {
  const response = await fetch(src, { referrerPolicy: 'no-referrer', signal });
  if (!response.ok) {
    // An unread body keeps the connection open.
    response.body?.cancel().catch(() => {});
    throw new PDFSmithError(
      'The server did not send an image of the document: the response has an error status. ' +
        'The file gets the alternative text of the image in a frame in its place. ' +
        'Make sure that the address of the image is correct, or load the image with the option `resolveImage`.',
      'image',
    );
  }
  const body = response.body;
  if (body === null) {
    return new Uint8Array(0);
  }
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    // eslint-disable-next-line no-await-in-loop -- The chunks of a response come one after the other.
    const chunk = await reader.read();
    if (chunk.done) {
      break;
    }
    size += chunk.value.length;
    if (size > MAX_IMAGE_SIZE) {
      reader.cancel().catch(() => {});
      throw tooLarge();
    }
    chunks.push(chunk.value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}

/** `true` in a page or a worker of a browser. Deno throws for `location` without its flag. */
function hasLocation(): boolean {
  try {
    return typeof location !== 'undefined';
  } catch {
    return false;
  }
}

/**
 * The default of the option `resolveImage` outside a browser. It reads each `data:` URL. Each other
 * `src` rejects with one shared error. The first rejection gives a warning.
 */
function serverImages(): (src: string, context: PDFImageContext) => Promise<Uint8Array> {
  let error: PDFSmithError | null = null;
  return (src, context) => {
    // A string that starts with `data:` has the scheme `data:`, so `fetch` sends no request.
    if (/^data:/i.test(src)) {
      return fetchImage(src, context);
    }
    if (error === null) {
      warnOnce(
        'pdfsmith: The render got no option `resolveImage` outside a browser, so it loads only `data:` images. ' +
          'A default request on a server can reach each host of the network of the server. ' +
          'Pass the option `resolveImage`, and load only the images of the hosts that you allow.',
      );
      error = new PDFSmithError(
        'The render loads only `data:` images outside a browser without the option `resolveImage`. ' +
          'A default request on a server can reach each host of the network of the server, so the file gets the alternative text of the image in a frame in its place. ' +
          'Pass the option `resolveImage`, and load only the images of the hosts that you allow.',
        'image',
      );
    }
    return Promise.reject(error);
  };
}

/** Rejects with the reason of the signal when it stops before the promise ends. */
function abortable<T>(promise: Promise<T>, signal: AbortSignal | undefined): Promise<T> {
  if (signal === undefined) {
    return promise;
  }
  return new Promise<T>((resolve, reject) => {
    const abort = (): void => reject(signal.reason);
    if (signal.aborted) {
      abort();
      return;
    }
    signal.addEventListener('abort', abort, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
  });
}

/** Loads one `src` and checks the size and the type of the file. */
async function loadImage(
  resolve: (src: string, context: PDFImageContext) => PDFImageResult | Promise<PDFImageResult>,
  src: string,
  context: PDFImageContext,
): Promise<LoadResult> {
  let bytes: Uint8Array;
  try {
    const value: unknown = await resolve(src, context);
    if (typeof Blob !== 'undefined' && value instanceof Blob) {
      // The size of a `Blob` is known before the read.
      if (value.size > MAX_IMAGE_SIZE) {
        return { error: tooLarge() };
      }
      bytes = new Uint8Array(await blobBytes(value));
    } else if (value instanceof ArrayBuffer || ArrayBuffer.isView(value)) {
      if (value.byteLength > MAX_IMAGE_SIZE) {
        return { error: tooLarge() };
      }
      bytes =
        value instanceof ArrayBuffer
          ? new Uint8Array(value)
          : new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
    } else {
      return { error: noImage() };
    }
    // A false `size` or `byteLength` can hide a larger file.
    if (bytes.length > MAX_IMAGE_SIZE) {
      return { error: tooLarge() };
    }
    const image = await checkImage(bytes);
    return image === null ? { error: notImage() } : { image };
  } catch (error) {
    return { error };
  }
}

/**
 * Loads each `src` one time, in the order of the list, with four requests at the same time at most.
 * Returns the images that loaded by `src`. Each other `src` gets one call of the option
 * `onImageError`, in the order of the list, after the last request. The option `signal` stops the
 * load: the promise then rejects with its reason, and no new request starts.
 *
 * - The first 500 sources load, and each other one is an error.
 * - The images keep `limit` bytes at most, in the order of the list. The first image above the
 *   limit and each image after it are errors.
 * - Without `resolveImage`, the default `fetch` exists only where the global `location` exists.
 *   In each other environment, the default reads only `data:` URLs.
 */
export async function loadImages(
  sources: readonly string[],
  settings: PDFImageSettings,
  limit = MAX_TOTAL_SIZE,
): Promise<Map<string, PDFLoadedImage>> {
  const images = new Map<string, PDFLoadedImage>();
  if (sources.length === 0) {
    return images;
  }
  const { signal, onImageError } = settings;
  // On a server, a default request can reach each host of its network.
  const resolve = settings.resolveImage ?? (hasLocation() ? fetchImage : serverImages());
  const context: PDFImageContext = { signal };
  const count = Math.min(sources.length, MAX_IMAGES);
  const results: LoadResult[] = [];
  let next = 0;
  let loaded = 0;
  const work = async (): Promise<void> => {
    if (next >= count || loaded > limit || (signal !== undefined && signal.aborted)) {
      return undefined;
    }
    const index = next;
    next += 1;
    const result = await loadImage(resolve, sources[index], context);
    if ('image' in result) {
      loaded += result.image.data.length;
    }
    results[index] = result;
    return work();
  };
  const workers: Promise<void>[] = [];
  for (let i = 0; i < Math.min(CONCURRENCY, count); i += 1) {
    workers.push(work());
  }
  await abortable(Promise.all(workers), signal);
  // The sum counts in the order of the list, so the order of the ends does not change the result.
  let total = 0;
  let full: PDFSmithError | null = null;
  let tooMany: PDFSmithError | null = null;
  for (let i = 0; i < sources.length; i += 1) {
    const result = results[i];
    if (full === null && result !== undefined && 'image' in result) {
      total += result.image.data.length;
      if (total <= limit) {
        images.set(sources[i], result.image);
        continue;
      }
      full = new PDFSmithError(
        'The images of the document are larger than 200 MB together. ' +
          'The render limits the size of all images, so the file gets the alternative text of this image and of each image after it in a frame. ' +
          'Make the images smaller in the option `resolveImage`, or split the document.',
        'image',
      );
    }
    if (onImageError !== undefined) {
      let error: unknown = full;
      if (full === null && result !== undefined) {
        error = (result as { readonly error: unknown }).error;
      } else if (full === null) {
        tooMany ??= new PDFSmithError(
          'The document has more than 500 images. ' +
            'The render loads 500 images at most, so a document cannot send too many requests. ' +
            'The file gets the alternative text of each other image in a frame. Split the document, or ignore this error.',
          'image',
        );
        error = tooMany;
      }
      onImageError(sources[i], error);
    }
  }
  return images;
}
