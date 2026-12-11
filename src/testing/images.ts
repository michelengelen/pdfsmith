/* eslint-disable no-bitwise -- The CRC and the Huffman codes are bit operations. */
/**
 * Image files for the tests, made by code in Node and in a browser. No image file comes into the repository from another place.
 *
 * - `makePNG` writes a PNG file with `CompressionStream`: gray, RGB, or RGBA, with an optional
 *   false size in its header.
 * - `makeJPEG` writes a baseline JPEG file of one gray channel. Each block of 8 by 8 pixels has
 *   one value, so the file needs only the DC coefficients.
 */

let crcTable: Uint32Array | null = null;

function crc32(bytes: Uint8Array): number {
  if (crcTable === null) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n += 1) {
      let c = n;
      for (let k = 0; k < 8; k += 1) {
        c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      }
      crcTable[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

async function deflate(data: Uint8Array): Promise<Uint8Array> {
  const stream = new ReadableStream<Uint8Array<ArrayBuffer>>({
    start(controller) {
      controller.enqueue(data as Uint8Array<ArrayBuffer>);
      controller.close();
    },
  }).pipeThrough(new CompressionStream('deflate'));
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  // eslint-disable-next-line no-await-in-loop -- The chunks come one after the other.
  for (let read = await reader.read(); !read.done; read = await reader.read()) {
    chunks.push(read.value);
    length += read.value.length;
  }
  const out = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

function concat(parts: readonly Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i += 1) {
    out[4 + i] = type.charCodeAt(i);
  }
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

export interface PNGOptions {
  /** `gray`, `rgb`, or `rgba`. */
  readonly color?: 'gray' | 'rgb' | 'rgba';
  /** The width and the height that the header gives, when they differ from the data. */
  readonly headerWidth?: number;
  readonly headerHeight?: number;
  /** The channels of a pixel, each from 0 to 255. */
  readonly pixel?: (x: number, y: number) => readonly number[];
  /** A filter byte for each row. 0 is the right value; 9 makes a broken file. */
  readonly filter?: number;
}

/** Writes a PNG file of `width` by `height` pixels. */
export async function makePNG(
  width: number,
  height: number,
  options: PNGOptions = {},
): Promise<Uint8Array> {
  const color = options.color ?? 'rgb';
  const channels = { gray: 1, rgb: 3, rgba: 4 }[color];
  const pixel =
    options.pixel ??
    ((x: number, y: number) => [
      Math.round((255 * x) / Math.max(1, width - 1)),
      Math.round((255 * y) / Math.max(1, height - 1)),
      160,
      x < width / 2 ? 255 : 128,
    ]);
  const stride = width * channels + 1;
  const raw = new Uint8Array(stride * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * stride] = options.filter ?? 0;
    for (let x = 0; x < width; x += 1) {
      const values = pixel(x, y);
      for (let c = 0; c < channels; c += 1) {
        raw[y * stride + 1 + x * channels + c] = color === 'gray' ? values[0] : values[c];
      }
    }
  }
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, options.headerWidth ?? width);
  view.setUint32(4, options.headerHeight ?? height);
  header[8] = 8;
  header[9] = { gray: 0, rgb: 2, rgba: 6 }[color];
  return concat([
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', await deflate(raw)),
    chunk('IEND', new Uint8Array(0)),
  ]);
}

/** The DC table of the luminance of Annex K of the JPEG standard. */
const DC_BITS = [0, 1, 5, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0];
const DC_VALUES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
/** An AC table with one code: the end of the block. */
const AC_BITS = [0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
const AC_VALUES = [0];

/** The canonical codes of a Huffman table: the code and its length for each value. */
function huffmanCodes(
  bits: readonly number[],
  values: readonly number[],
): Map<number, [number, number]> {
  const codes = new Map<number, [number, number]>();
  let code = 0;
  let k = 0;
  for (let length = 1; length <= 16; length += 1) {
    for (let i = 0; i < bits[length - 1]; i += 1) {
      codes.set(values[k], [code, length]);
      code += 1;
      k += 1;
    }
    code <<= 1;
  }
  return codes;
}

class BitWriter {
  readonly bytes: number[] = [];

  #value = 0;

  #count = 0;

  write(code: number, length: number): void {
    for (let i = length - 1; i >= 0; i -= 1) {
      this.#value = (this.#value << 1) | ((code >> i) & 1);
      this.#count += 1;
      if (this.#count === 8) {
        this.bytes.push(this.#value);
        // A byte 0xFF in the data needs a 0x00 after it.
        if (this.#value === 0xff) {
          this.bytes.push(0);
        }
        this.#value = 0;
        this.#count = 0;
      }
    }
  }

  flush(): void {
    while (this.#count !== 0) {
      this.write(1, 1);
    }
  }
}

function segment(marker: number, data: readonly number[]): number[] {
  const length = data.length + 2;
  return [0xff, marker, length >> 8, length & 0xff, ...data];
}

/**
 * Writes a baseline JPEG file of one gray channel. `shade(column, row)` gives the value of each
 * block of 8 by 8 pixels, from 0 to 255.
 */
export function makeJPEG(
  width: number,
  height: number,
  shade: (column: number, row: number) => number = (column, row) =>
    (column + row) % 2 === 0 ? 60 : 200,
): Uint8Array {
  const dc = huffmanCodes(DC_BITS, DC_VALUES);
  const ac = huffmanCodes(AC_BITS, AC_VALUES);
  const out = new BitWriter();
  const columns = Math.ceil(width / 8);
  const rows = Math.ceil(height / 8);
  let previous = 0;
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      // With a quantizer of 8, the DC coefficient of a flat block is its value less 128.
      const value = Math.max(0, Math.min(255, Math.round(shade(column, row)))) - 128;
      const diff = value - previous;
      previous = value;
      const magnitude = Math.abs(diff);
      const size = magnitude === 0 ? 0 : 32 - Math.clz32(magnitude);
      const [code, length] = dc.get(size)!;
      out.write(code, length);
      if (size > 0) {
        out.write(diff >= 0 ? diff : (diff - 1) & ((1 << size) - 1), size);
      }
      const [end, endLength] = ac.get(0)!;
      out.write(end, endLength);
    }
  }
  out.flush();
  const bytes = [
    0xff,
    0xd8,
    ...segment(0xdb, [0, ...new Array(64).fill(8)]),
    ...segment(0xc0, [8, height >> 8, height & 0xff, width >> 8, width & 0xff, 1, 1, 0x11, 0]),
    ...segment(0xc4, [0x00, ...DC_BITS, ...DC_VALUES]),
    ...segment(0xc4, [0x10, ...AC_BITS, ...AC_VALUES]),
    ...segment(0xda, [1, 1, 0x00, 0, 63, 0]),
    ...out.bytes,
    0xff,
    0xd9,
  ];
  return new Uint8Array(bytes);
}

/** A `data:` URL of the bytes of a file. */
export function dataUrl(bytes: Uint8Array, type: string): string {
  let text = '';
  for (const byte of bytes) {
    text += String.fromCharCode(byte);
  }
  return `data:${type};base64,${btoa(text)}`;
}

/** A PNG file with one more chunk after its `IHDR` chunk. */
export function withChunk(png: Uint8Array, type: string, data: Uint8Array): Uint8Array {
  // The signature has 8 bytes, and the `IHDR` chunk has 25.
  return concat([png.subarray(0, 33), chunk(type, data), png.subarray(33)]);
}

/** A JPEG file with one more segment after its start marker. */
export function withSegment(jpeg: Uint8Array, marker: number, data: readonly number[]): Uint8Array {
  return new Uint8Array([...jpeg.subarray(0, 2), ...segment(marker, data), ...jpeg.subarray(2)]);
}
