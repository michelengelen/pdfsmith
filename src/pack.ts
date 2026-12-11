/**
 * The pack of a finished file. `pdfkit` writes each object as text, and a cross-reference table
 * with 20 bytes for each object. A tagged file has thousands of small objects: one for each
 * structure element. The pack puts the objects without a stream into compressed object streams,
 * and it replaces the table with a compressed cross-reference stream. Both are parts of PDF 1.5.
 *
 * The pack reads only the form that `pdfkit` writes: one cross-reference table, objects of
 * generation 0, and a trailer. It returns a file of another form without a change.
 */

/** The objects of one object stream. More objects compress better, but a reader loads all of them. */
const OBJECTS_PER_STREAM = 200;

const encoder = new TextEncoder();
const decoder = new TextDecoder('latin1');

/** Whether the platform has the stream that the pack compresses with. */
export function canPack(): boolean {
  return typeof CompressionStream === 'function';
}

async function deflate(data: Uint8Array): Promise<Uint8Array> {
  const source = new ReadableStream<BufferSource>({
    start(controller) {
      controller.enqueue(data as Uint8Array<ArrayBuffer>);
      controller.close();
    },
  });
  const reader = source.pipeThrough(new CompressionStream('deflate')).getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  // eslint-disable-next-line no-await-in-loop -- Each chunk comes after the chunk before it.
  for (let read = await reader.read(); !read.done; read = await reader.read()) {
    chunks.push(read.value);
    length += read.value.length;
  }
  return join(chunks, length);
}

function join(chunks: readonly Uint8Array[], length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}

/** The index of the last place of `text` in the last `window` bytes, or -1. */
function lastIndexOf(bytes: Uint8Array, text: string, window: number): number {
  const from = Math.max(0, bytes.length - window);
  const index = decoder.decode(bytes.subarray(from)).lastIndexOf(text);
  return index === -1 ? -1 : from + index;
}

/** Whether the bytes before `end` are the bytes of `text`. */
function endsWith(bytes: Uint8Array, end: number, text: string): boolean {
  if (end < text.length) {
    return false;
  }
  for (let i = 0; i < text.length; i += 1) {
    if (bytes[end - text.length + i] !== text.charCodeAt(i)) {
      return false;
    }
  }
  return true;
}

/** An object of the file: its number, and its bytes from `N 0 obj` to `endobj`. */
interface FileObject {
  readonly id: number;
  readonly start: number;
  readonly end: number;
}

/** The parts of a file of `pdfkit`, or `null` for a file of another form. */
function readFile(bytes: Uint8Array): {
  readonly objects: FileObject[];
  /** The number of entries of the table: one more than the largest object number. */
  readonly size: number;
  /** The entries of the trailer without `/Size`. */
  readonly trailer: string;
  readonly root: number;
  readonly info: number;
} | null {
  const startxref = lastIndexOf(bytes, 'startxref', 64);
  if (startxref === -1) {
    return null;
  }
  const table = Number(
    /^startxref\s+(\d+)\s+%%EOF\s*$/.exec(decoder.decode(bytes.subarray(startxref)))?.[1],
  );
  if (!Number.isInteger(table) || table <= 0 || table >= startxref) {
    return null;
  }
  const tail = decoder.decode(bytes.subarray(table, startxref));
  const head = /^xref\n0 (\d+)\n/.exec(tail);
  if (head === null) {
    return null;
  }
  const size = Number(head[1]);
  const entries = head[0].length;
  const trailerAt = entries + size * 20;
  const trailer = /^trailer\n<<\n([\s\S]*)>>\n$/.exec(tail.slice(trailerAt));
  if (trailer === null || !/^\/Size \d+\n/.test(trailer[1])) {
    return null;
  }
  const root = Number(/\/Root (\d+) 0 R\n/.exec(trailer[1])?.[1]);
  const info = Number(/\/Info (\d+) 0 R\n/.exec(trailer[1])?.[1] ?? -1);
  if (!Number.isInteger(root) || /\/Encrypt /.test(trailer[1])) {
    return null;
  }
  const starts: { id: number; start: number }[] = [];
  for (let id = 0; id < size; id += 1) {
    const line = tail.slice(entries + id * 20, entries + id * 20 + 20);
    const entry = /^(\d{10}) (\d{5}) ([nf]) \n$/.exec(line);
    if (entry === null) {
      return null;
    }
    if (entry[3] === 'n') {
      if (entry[2] !== '00000') {
        return null;
      }
      starts.push({ id, start: Number(entry[1]) });
    } else if (id !== 0) {
      return null;
    }
  }
  // An object ends where the next object of the file starts.
  starts.sort((a, b) => a.start - b.start);
  const objects = starts.map(({ id, start }, index) => ({
    id,
    start,
    end: index + 1 < starts.length ? starts[index + 1].start : table,
  }));
  for (const object of objects) {
    const header = `${object.id} 0 obj\n`;
    if (
      object.end > table ||
      decoder.decode(bytes.subarray(object.start, object.start + header.length)) !== header ||
      !endsWith(bytes, object.end, '\nendobj\n')
    ) {
      return null;
    }
  }
  return { objects, size, trailer: trailer[1].replace(/^\/Size \d+\n/, ''), root, info };
}

/** The bytes of a number with `width` bytes, the most significant byte first. */
function writeNumber(target: Uint8Array, at: number, value: number, width: number): void {
  let rest = value;
  for (let i = width - 1; i >= 0; i -= 1) {
    target[at + i] = rest % 256;
    rest = Math.floor(rest / 256);
  }
}

/**
 * Packs a file of `pdfkit`: object streams and a cross-reference stream. The objects with a
 * stream stay as they are. The catalog and the information dictionary also stay, so a simple tool
 * finds the title and the mark of a tagged file without a decompression.
 *
 * The function returns the same bytes on a platform without `CompressionStream`, and for a file
 * that is not of the form of `pdfkit`.
 */
export async function packFile(bytes: Uint8Array): Promise<Uint8Array> {
  if (!canPack()) {
    return bytes;
  }
  const file = readFile(bytes);
  if (file === null) {
    return bytes;
  }
  const kept: FileObject[] = [];
  const packed: FileObject[] = [];
  for (const object of file.objects) {
    if (
      object.id === file.root ||
      object.id === file.info ||
      endsWith(bytes, object.end, '\nendstream\nendobj\n')
    ) {
      kept.push(object);
    } else {
      packed.push(object);
    }
  }
  if (packed.length === 0) {
    return bytes;
  }
  packed.sort((a, b) => a.id - b.id);
  // The object streams, each with the numbers and the offsets of its objects before their text.
  const groups: FileObject[][] = [];
  for (let i = 0; i < packed.length; i += OBJECTS_PER_STREAM) {
    groups.push(packed.slice(i, i + OBJECTS_PER_STREAM));
  }
  const streams = await Promise.all(
    groups.map(async (group) => {
      const pairs: string[] = [];
      const bodies: Uint8Array[] = [];
      let offset = 0;
      for (const object of group) {
        // The text of the object, without `N 0 obj` and `endobj`.
        const body = bytes.subarray(
          object.start + `${object.id} 0 obj\n`.length,
          object.end - 'endobj\n'.length,
        );
        pairs.push(`${object.id} ${offset}`);
        bodies.push(body);
        offset += body.length;
      }
      const header = encoder.encode(`${pairs.join(' ')}\n`);
      const data = await deflate(join([header, ...bodies], header.length + offset));
      return { count: group.length, first: header.length, data };
    }),
  );
  const chunks: Uint8Array[] = [];
  let length = 0;
  const write = (chunk: Uint8Array) => {
    chunks.push(chunk);
    length += chunk.length;
  };
  // Each number of the new table: the type of the entry and its two fields.
  const size = file.size + streams.length + 1;
  const types = new Uint8Array(size);
  const first = new Float64Array(size);
  const second = new Uint16Array(size);
  second[0] = 65535;
  // The header of the file: the bytes before the first object.
  write(bytes.subarray(0, file.objects[0].start));
  for (const object of kept) {
    types[object.id] = 1;
    first[object.id] = length;
    write(bytes.subarray(object.start, object.end));
  }
  streams.forEach((stream, index) => {
    const id = file.size + index;
    types[id] = 1;
    first[id] = length;
    groups[index].forEach((object, place) => {
      types[object.id] = 2;
      first[object.id] = id;
      second[object.id] = place;
    });
    write(
      encoder.encode(
        `${id} 0 obj\n<<\n/Type /ObjStm\n/N ${stream.count}\n/First ${stream.first}\n` +
          `/Filter /FlateDecode\n/Length ${stream.data.length}\n>>\nstream\n`,
      ),
    );
    write(stream.data);
    write(encoder.encode('\nendstream\nendobj\n'));
  });
  const table = size - 1;
  types[table] = 1;
  first[table] = length;
  // The width of an offset in bytes: the offset of the table is the largest one.
  let width = 1;
  while (256 ** width <= length) {
    width += 1;
  }
  const row = 1 + width + 2;
  const rows = new Uint8Array(size * row);
  for (let id = 0; id < size; id += 1) {
    rows[id * row] = types[id];
    writeNumber(rows, id * row + 1, first[id], width);
    writeNumber(rows, id * row + 1 + width, second[id], 2);
  }
  const data = await deflate(rows);
  write(
    encoder.encode(
      `${table} 0 obj\n<<\n/Type /XRef\n/Size ${size}\n/W [1 ${width} 2]\n${file.trailer}` +
        `/Filter /FlateDecode\n/Length ${data.length}\n>>\nstream\n`,
    ),
  );
  write(data);
  write(encoder.encode(`\nendstream\nendobj\nstartxref\n${first[table]}\n%%EOF\n`));
  return join(chunks, length);
}
