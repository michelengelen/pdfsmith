import {
  STANDARD_CODE_FAMILY,
  countTableColumns,
  createFontSet,
  readDocument,
  wellFormedText
} from "./chunk-6OBMSOMR.js";
import {
  PDFSmithError
} from "./chunk-OAOHO4C7.js";

// src/conformance.ts
var START = 'The option `conformance` is "pdf-ua-1", but ';
function show(text) {
  const line = text.replace(/\s+/g, " ").trim();
  return JSON.stringify(line.length > 120 ? `${line.slice(0, 117)}...` : line);
}
function checkAccessibleInput(document) {
  if (document.title === null) {
    throw new PDFSmithError(
      `${START}the input has no title. A file of PDF/UA-1 must have a title, which a reader shows in place of the file name. Give the field \`title\` of the input.`,
      "conformance"
    );
  }
  if (document.withoutAlt.length > 0) {
    throw new PDFSmithError(
      `${START}the image ${show(document.withoutAlt[0])} has no alternative text. A screen reader cannot tell the content of the image. Give the field \`alt\` of the image, or an empty text for an image that only decorates the page.`,
      "conformance"
    );
  }
  if (document.skippedHeadings.length > 0) {
    const { level, previous, text } = document.skippedHeadings[0];
    throw new PDFSmithError(
      previous === 0 ? `${START}the first heading ${show(text)} has the level ${level}. A file of PDF/UA-1 starts its headings at level 1, or a screen reader gives a wrong outline. Give the first heading the level 1.` : `${START}the heading ${show(text)} has the level ${level} after a heading of level ${previous}. A file of PDF/UA-1 does not skip a heading level, or a screen reader gives a wrong outline. Give the heading the level ${previous + 1} at most.`,
      "conformance"
    );
  }
}
function checkAccessibleFonts(standardFonts) {
  if (standardFonts.length > 0) {
    throw new PDFSmithError(
      `${START}the file uses the standard font ${standardFonts.join(", ")}, which is not a part of the file. A file of PDF/UA-1 holds each of its fonts, so each reader shows the same text. Pass the font files with the option \`fonts\`. The option \`font\` names the family of the text, and the option \`codeFont\` names the family of code.`,
      "conformance"
    );
  }
}

// src/images.ts
var MAX_IMAGES = 500;
var MAX_IMAGE_SIZE = 20 * 1024 * 1024;
var MAX_TOTAL_SIZE = 200 * 1024 * 1024;
var MAX_PIXELS = 25e6;
var MAX_SIDE = 2e4;
var CONCURRENCY = 4;
var warned = /* @__PURE__ */ new Set();
function warnOnce(message) {
  const env = globalThis.process?.env;
  if (env?.NODE_ENV !== "production" && !warned.has(message)) {
    warned.add(message);
    console.warn(message);
  }
}
var PNG_CHANNELS = /* @__PURE__ */ new Map([
  [0, 1],
  [2, 3],
  [3, 1],
  [4, 2],
  [6, 4]
]);
var PNG_DEPTHS = /* @__PURE__ */ new Map([
  [0, [1, 2, 4, 8, 16]],
  [2, [8, 16]],
  [3, [1, 2, 4, 8]],
  [4, [8, 16]],
  [6, [8, 16]]
]);
var ADAM7 = [
  [0, 8, 0, 8],
  [4, 8, 0, 8],
  [0, 4, 4, 8],
  [2, 4, 0, 4],
  [0, 2, 2, 4],
  [1, 2, 0, 2],
  [0, 1, 1, 2]
];
function notImage() {
  return new PDFSmithError(
    "An image of the document is not a PNG or JPEG file that the render can read. The file gets the alternative text of the image in a frame in its place. Convert the image to PNG or JPEG in the option `resolveImage`, for example with a canvas.",
    "image"
  );
}
function tooLarge() {
  return new PDFSmithError(
    "An image of the document is larger than 20 MB or than 25,000,000 pixels. The render limits the size of one image, so the file gets the alternative text of the image in a frame in its place. Make the image smaller in the option `resolveImage`.",
    "image"
  );
}
function noImage() {
  return new PDFSmithError(
    "The render got no image for an image of the document. The file gets the alternative text of the image in a frame in its place. Make the option `resolveImage` return the bytes of the image, or ignore this error to skip the image.",
    "image"
  );
}
function jpegHeader(bytes, view) {
  let i = 2;
  while (i + 9 <= bytes.length && bytes[i] === 255) {
    const marker = bytes[i + 1];
    if (marker === 255) {
      i += 1;
    } else if (marker === 1 || marker >= 208 && marker <= 216) {
      i += 2;
    } else if (marker === 217 || marker === 218) {
      return null;
    } else if (marker >= 192 && marker <= 207 && marker !== 196) {
      const components = bytes[i + 9];
      if (bytes[i + 4] !== 8 || components !== 1 && components !== 3 && components !== 4) {
        return null;
      }
      return {
        type: "jpeg",
        width: view.getUint16(i + 7),
        height: view.getUint16(i + 5),
        rows: [],
        chunks: []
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
function pngHeader(bytes, view) {
  if (bytes.length < 33 || view.getUint32(12) !== 1229472850 || view.getUint32(8) !== 13) {
    return null;
  }
  const width = view.getUint32(16);
  const height = view.getUint32(20);
  const depth = bytes[24];
  const color = bytes[25];
  const interlace = bytes[28];
  if (PNG_DEPTHS.get(color)?.includes(depth) !== true || bytes[26] !== 0 || bytes[27] !== 0 || interlace > 1) {
    return null;
  }
  const chunks = [];
  let palette = false;
  for (let i = 33; i + 12 <= bytes.length; ) {
    const length = view.getUint32(i);
    const type = view.getUint32(i + 4);
    if (length > bytes.length - i - 12) {
      return null;
    }
    if (type === 1229209940) {
      chunks.push(bytes.subarray(i + 8, i + 8 + length));
    } else if (type === 1229472850 || type === 1633899596 || type === 1717785676 || type === 1717846356) {
      return null;
    } else if (type === 1347179589) {
      palette = true;
    } else if (type === 1229278788) {
      break;
    }
    i += 12 + length;
  }
  if (chunks.length === 0 || color === 3 && !palette) {
    return null;
  }
  const bits = depth * PNG_CHANNELS.get(color);
  const rows = [];
  const passes = interlace === 1 ? ADAM7 : [[0, 1, 0, 1]];
  for (const [x0, dx, y0, dy] of passes) {
    const columns = Math.ceil(Math.max(0, width - x0) / dx);
    const count = Math.ceil(Math.max(0, height - y0) / dy);
    if (columns > 0 && count > 0) {
      rows.push([count, 1 + Math.ceil(columns * bits / 8)]);
    }
  }
  return { type: "png", width, height, rows, chunks };
}
function readHeader(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  if (bytes.length >= 8 && view.getUint32(0) === 2303741511 && view.getUint32(4) === 218765834) {
    return pngHeader(bytes, view);
  }
  if (bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) {
    return jpegHeader(bytes, view);
  }
  return null;
}
async function checkPNGData(header) {
  const stream = new ReadableStream({
    start(controller) {
      for (const chunk of header.chunks) {
        controller.enqueue(chunk);
      }
      controller.close();
    }
  }).pipeThrough(new DecompressionStream("deflate"));
  const reader = stream.getReader();
  let pass = 0;
  let row = 0;
  let next = 0;
  let offset = 0;
  try {
    for (; ; ) {
      const chunk = await reader.read();
      if (chunk.done) {
        return pass >= header.rows.length;
      }
      const data = chunk.value;
      while (pass < header.rows.length && next < offset + data.length) {
        if (data[next - offset] > 4) {
          reader.cancel().catch(() => {
          });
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
        reader.cancel().catch(() => {
        });
        return true;
      }
    }
  } catch {
    return false;
  }
}
async function checkImage(bytes) {
  const header = readHeader(bytes);
  if (header === null || header.width === 0 || header.height === 0) {
    return null;
  }
  if (header.width > MAX_SIDE || header.height > MAX_SIDE || header.width * header.height > MAX_PIXELS) {
    throw tooLarge();
  }
  if (header.type === "png" && !await checkPNGData(header)) {
    return null;
  }
  return { type: header.type, width: header.width, height: header.height, data: bytes };
}
function blobBytes(blob) {
  if (typeof blob.arrayBuffer === "function") {
    return blob.arrayBuffer();
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });
}
async function fetchImage(src, { signal }) {
  const response = await fetch(src, { referrerPolicy: "no-referrer", signal });
  if (!response.ok) {
    response.body?.cancel().catch(() => {
    });
    throw new PDFSmithError(
      "The server did not send an image of the document: the response has an error status. The file gets the alternative text of the image in a frame in its place. Make sure that the address of the image is correct, or load the image with the option `resolveImage`.",
      "image"
    );
  }
  const body = response.body;
  if (body === null) {
    return new Uint8Array(0);
  }
  const reader = body.getReader();
  const chunks = [];
  let size = 0;
  for (; ; ) {
    const chunk = await reader.read();
    if (chunk.done) {
      break;
    }
    size += chunk.value.length;
    if (size > MAX_IMAGE_SIZE) {
      reader.cancel().catch(() => {
      });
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
function hasLocation() {
  try {
    return typeof location !== "undefined";
  } catch {
    return false;
  }
}
function serverImages() {
  let error = null;
  return (src, context) => {
    if (/^data:/i.test(src)) {
      return fetchImage(src, context);
    }
    if (error === null) {
      warnOnce(
        "pdfsmith: The render got no option `resolveImage` outside a browser, so it loads only `data:` images. A default request on a server can reach each host of the network of the server. Pass the option `resolveImage`, and load only the images of the hosts that you allow."
      );
      error = new PDFSmithError(
        "The render loads only `data:` images outside a browser without the option `resolveImage`. A default request on a server can reach each host of the network of the server, so the file gets the alternative text of the image in a frame in its place. Pass the option `resolveImage`, and load only the images of the hosts that you allow.",
        "image"
      );
    }
    return Promise.reject(error);
  };
}
function abortable(promise, signal) {
  if (signal === void 0) {
    return promise;
  }
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason);
    if (signal.aborted) {
      abort();
      return;
    }
    signal.addEventListener("abort", abort, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
  });
}
async function loadImage(resolve, src, context) {
  let bytes;
  try {
    const value = await resolve(src, context);
    if (typeof Blob !== "undefined" && value instanceof Blob) {
      if (value.size > MAX_IMAGE_SIZE) {
        return { error: tooLarge() };
      }
      bytes = new Uint8Array(await blobBytes(value));
    } else if (value instanceof ArrayBuffer || ArrayBuffer.isView(value)) {
      if (value.byteLength > MAX_IMAGE_SIZE) {
        return { error: tooLarge() };
      }
      bytes = value instanceof ArrayBuffer ? new Uint8Array(value) : new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
    } else {
      return { error: noImage() };
    }
    if (bytes.length > MAX_IMAGE_SIZE) {
      return { error: tooLarge() };
    }
    const image = await checkImage(bytes);
    return image === null ? { error: notImage() } : { image };
  } catch (error) {
    return { error };
  }
}
async function loadImages(sources, settings, limit = MAX_TOTAL_SIZE) {
  const images = /* @__PURE__ */ new Map();
  if (sources.length === 0) {
    return images;
  }
  const { signal, onImageError } = settings;
  const resolve = settings.resolveImage ?? (hasLocation() ? fetchImage : serverImages());
  const context = { signal };
  const count = Math.min(sources.length, MAX_IMAGES);
  const results = [];
  let next = 0;
  let loaded = 0;
  const work = async () => {
    if (next >= count || loaded > limit || signal !== void 0 && signal.aborted) {
      return void 0;
    }
    const index = next;
    next += 1;
    const result = await loadImage(resolve, sources[index], context);
    if ("image" in result) {
      loaded += result.image.data.length;
    }
    results[index] = result;
    return work();
  };
  const workers = [];
  for (let i = 0; i < Math.min(CONCURRENCY, count); i += 1) {
    workers.push(work());
  }
  await abortable(Promise.all(workers), signal);
  let total = 0;
  let full = null;
  let tooMany = null;
  for (let i = 0; i < sources.length; i += 1) {
    const result = results[i];
    if (full === null && result !== void 0 && "image" in result) {
      total += result.image.data.length;
      if (total <= limit) {
        images.set(sources[i], result.image);
        continue;
      }
      full = new PDFSmithError(
        "The images of the document are larger than 200 MB together. The render limits the size of all images, so the file gets the alternative text of this image and of each image after it in a frame. Make the images smaller in the option `resolveImage`, or split the document.",
        "image"
      );
    }
    if (onImageError !== void 0) {
      let error = full;
      if (full === null && result !== void 0) {
        error = result.error;
      } else if (full === null) {
        tooMany ??= new PDFSmithError(
          "The document has more than 500 images. The render loads 500 images at most, so a document cannot send too many requests. The file gets the alternative text of each other image in a frame. Split the document, or ignore this error.",
          "image"
        );
        error = tooMany;
      }
      onImageError(sources[i], error);
    }
  }
  return images;
}

// src/layout/bidi.ts
import bidiFactory from "bidi-js";
var engine = null;
function bidi() {
  engine ??= bidiFactory();
  return engine;
}
var RTL = /[\u0590-\u08FF\u200F\u202B\u202E\u2067\uFB1D-\uFDFF\uFE70-\uFEFE]/;
function hasRTL(text) {
  return RTL.test(text);
}
var SOFT_PIECE = 512;
var HARD_PIECE = 2048;
var MAX_DEPTH = 125;
var LRE = 8234;
var PDF = 8236;
var RLO = 8238;
var LRI = 8294;
var RLI = 8295;
var FSI = 8296;
var PDI = 8297;
var LINE_FEED = 10;
function strongOf(char) {
  switch (bidi().getBidiCharTypeName(char)) {
    case "L":
      return 1;
    case "R":
      return 2;
    case "AL":
      return 3;
    default:
      return 0;
  }
}
function resolveIsolates(text) {
  let frames = [0];
  let changed = null;
  for (let i = text.length - 1; i >= 0; i -= 1) {
    const code = text.charCodeAt(i);
    if (code === LINE_FEED) {
      frames = [0];
    } else if (code === PDI) {
      frames.push(0);
    } else if (code === LRI || code === RLI || code === FSI) {
      let strong;
      if (frames.length > 1) {
        strong = frames.pop();
      } else {
        strong = frames[0];
        frames[0] = 0;
      }
      if (code === FSI) {
        changed ??= text.split("");
        changed[i] = strong >= 2 ? "\u2067" : "\u2066";
      }
    } else {
      const strong = code < 128 ? asciiStrong(code) : strongOf(text[i]);
      if (strong !== 0) {
        frames[frames.length - 1] = strong;
      }
    }
  }
  return changed === null ? text : changed.join("");
}
function piecelevels(text, from, to, prefix, rtl, levels) {
  const result = bidi().getEmbeddingLevels(prefix + text.slice(from, to), rtl ? "rtl" : "ltr");
  levels.set(result.levels.subarray(prefix.length, prefix.length + to - from), from);
}
function lineLevels(text, from, to, rtl, levels) {
  if (to - from <= SOFT_PIECE) {
    if (to > from) {
      piecelevels(text, from, to, "", rtl, levels);
    }
    return;
  }
  const paired = pairedSpans(text, from, to);
  const open = [];
  let overflow = 0;
  let lastStrong = "";
  let lastType = 0;
  let start = from;
  let prefix = "";
  for (let i = from; i < to; i += 1) {
    const length = i - start;
    const code = text.charCodeAt(i);
    const type = code < 128 ? asciiStrong(code) : strongOf(text[i]);
    const low = code >= 56320 && code <= 57343;
    const soft = length >= SOFT_PIECE && type !== 0 && type === lastType && paired[i - from] === 0 && !open.some((char) => isIsolate(char.charCodeAt(0)));
    if (!low && (soft || length >= HARD_PIECE)) {
      piecelevels(text, start, i, prefix, rtl, levels);
      prefix = open.join("") + (soft ? "" : lastStrong);
      start = i;
    }
    if (code >= LRE && code <= RLO && code !== PDF) {
      if (open.length < MAX_DEPTH && overflow === 0) {
        open.push(text[i]);
      } else {
        overflow += 1;
      }
    } else if (code === LRI || code === RLI || code === FSI) {
      if (open.length < MAX_DEPTH && overflow === 0) {
        open.push(text[i]);
      } else {
        overflow += 1;
      }
    } else if (code === PDF) {
      if (overflow > 0) {
        overflow -= 1;
      } else if (open.length > 0 && !isIsolate(open[open.length - 1].charCodeAt(0))) {
        open.pop();
      }
    } else if (code === PDI) {
      overflow = 0;
      while (open.length > 0 && !isIsolate(open[open.length - 1].charCodeAt(0))) {
        open.pop();
      }
      open.pop();
    }
    if (type !== 0) {
      lastStrong = text[i];
    }
    lastType = type;
  }
  piecelevels(text, start, to, prefix, rtl, levels);
}
var MAX_BRACKETS = 63;
function pairedSpans(text, from, to) {
  const engineOf = bidi();
  const counts = new Int32Array(to - from + 1);
  const closers = [];
  const starts = [];
  for (let i = from; i < to; i += 1) {
    const char = text[i];
    if (char.charCodeAt(0) < 40) {
      continue;
    }
    const closer = engineOf.openingToClosingBracket(char);
    if (closer !== null) {
      if (closers.length === MAX_BRACKETS) {
        counts[i - from + 1] += 1;
        return accumulate(counts);
      }
      closers.push(engineOf.getCanonicalBracket(closer) ?? closer);
      starts.push(i - from);
    } else if (engineOf.closingToOpeningBracket(char) !== null) {
      const canonical = engineOf.getCanonicalBracket(char) ?? char;
      const index = closers.lastIndexOf(canonical);
      if (index !== -1) {
        counts[starts[index] + 1] += 1;
        counts[i - from + 1] -= 1;
        closers.length = index;
        starts.length = index;
      }
    }
  }
  return accumulate(counts);
}
function accumulate(counts) {
  for (let i = 1; i < counts.length; i += 1) {
    counts[i] += counts[i - 1];
  }
  return counts;
}
function isIsolate(code) {
  return code === LRI || code === RLI || code === FSI;
}
function asciiStrong(code) {
  return code >= 65 && code <= 90 || code >= 97 && code <= 122 ? 1 : 0;
}
function bidiLevels(text, rtl) {
  const levels = new Uint8Array(text.length).fill(rtl ? 1 : 0);
  const work = text.includes("\u2068") ? resolveIsolates(text) : text;
  let start = 0;
  for (; ; ) {
    const end = work.indexOf("\n", start);
    lineLevels(work, start, end === -1 ? work.length : end, rtl, levels);
    if (end === -1) {
      return levels;
    }
    start = end + 1;
  }
}
function mirrorText(text) {
  let result = null;
  const engineOf = bidi();
  for (let i = 0; i < text.length; i += 1) {
    const mirror = engineOf.getMirroredCharacter(text[i]);
    if (mirror !== null) {
      result ??= text.slice(0, i);
    }
    if (result !== null) {
      result += mirror ?? text[i];
    }
  }
  return result ?? text;
}
function visualOrder(levels) {
  const order = levels.map((_, index) => index);
  let max = 0;
  let minOdd = Infinity;
  for (const level of levels) {
    max = Math.max(max, level);
    minOdd = Math.min(minOdd, level % 2 === 1 ? level : level + 1);
  }
  for (let level = max; level >= minOdd; level -= 1) {
    for (let i = 0; i < order.length; i += 1) {
      if (levels[order[i]] >= level) {
        let end = i;
        while (end + 1 < order.length && levels[order[end + 1]] >= level) {
          end += 1;
        }
        for (let a = i, b = end; a < b; a += 1, b -= 1) {
          const item = order[a];
          order[a] = order[b];
          order[b] = item;
        }
        i = end;
      }
    }
  }
  return order;
}
function visualText(text, rtl) {
  if (!rtl && !hasRTL(text)) {
    return text;
  }
  const levels = bidiLevels(text, rtl);
  const order = visualOrder(Array.from(levels));
  let result = "";
  for (const index of order) {
    const char = text[index];
    result += levels[index] % 2 === 1 ? mirrorText(char) : char;
  }
  return result;
}

// src/layout/fontChooser.ts
var FontChooser = class {
  #families = /* @__PURE__ */ new Map();
  #text;
  /** The faces of the fallback families. */
  #fallback = [];
  #measurer;
  /** The slots of each family that have a face of their own. */
  #exact = /* @__PURE__ */ new Map();
  #textFamily;
  #onMiss;
  constructor(fonts, measurer, onMiss) {
    this.#measurer = measurer;
    this.#onMiss = onMiss;
    this.#textFamily = fonts.textFamily;
    const lists = /* @__PURE__ */ new Map();
    fonts.faces.forEach((face, index) => {
      const key = face.family.toLowerCase();
      let list = lists.get(key);
      if (list === void 0) {
        list = [-1, -1, -1, -1];
        lists.set(key, list);
      }
      const slot = (face.bold ? 2 : 0) + (face.italic ? 1 : 0);
      if (list[slot] === -1) {
        list[slot] = index;
      }
    });
    for (const [key, list] of lists) {
      this.#exact.set(
        key,
        list.map((index) => index !== -1)
      );
      const first = list.find((index) => index !== -1);
      const regular = list[0] === -1 ? first : list[0];
      const filled = [
        regular,
        list[1] === -1 ? regular : list[1],
        list[2] === -1 ? regular : list[2],
        -1
      ];
      if (list[3] !== -1) {
        filled[3] = list[3];
      } else {
        filled[3] = list[2] === -1 ? filled[1] : list[2];
      }
      this.#families.set(key, filled);
    }
    this.#text = this.#families.get(fonts.textFamily.toLowerCase()) ?? [0, 0, 0, 0];
    for (const family of fonts.fallback) {
      const faces = this.#families.get(family.toLowerCase());
      if (faces !== void 0 && !this.#fallback.includes(faces)) {
        this.#fallback.push(faces);
      }
    }
  }
  /** The face of a family with a weight and a style. An unknown family gives the text family. */
  face(family, bold, italic) {
    const slot = (bold ? 2 : 0) + (italic ? 1 : 0);
    const name = family ?? this.#textFamily;
    const key = name.toLowerCase();
    const faces = this.#families.get(key);
    if (this.#onMiss !== void 0 && (faces === void 0 || !this.#exact.get(key)[slot])) {
      this.#onMiss(name, bold, italic);
    }
    return (faces ?? this.#text)[slot];
  }
  /**
   * The face for a character: the face of the run when it has the character, else the first face
   * of a fallback family with the character, else `-1`. The usual case costs one lookup.
   */
  faceFor(face, codePoint, bold, italic) {
    const measurer = this.#measurer;
    if (measurer.hasChar(face, codePoint)) {
      return face;
    }
    const slot = (bold ? 2 : 0) + (italic ? 1 : 0);
    for (let i = 0; i < this.#fallback.length; i += 1) {
      const other = this.#fallback[i][slot];
      if (other !== face && measurer.hasChar(other, codePoint)) {
        return other;
      }
    }
    return -1;
  }
};

// src/layout/flow.ts
function heightOf(lines, count) {
  let height = 0;
  for (let i = 0; i < count && i < lines.length; i += 1) {
    height += lines[i].height;
  }
  return height;
}
function paddingTo(list, frame) {
  let sum = 0;
  const end = list.indexOf(frame);
  for (let i = 0; i <= end; i += 1) {
    sum += list[i].padding;
  }
  return sum;
}
function sumPadding(list) {
  let sum = 0;
  for (const frame of list) {
    sum += frame.padding;
  }
  return sum;
}
function placeLine(line, x, top, artifact = false) {
  return {
    y: top,
    height: line.height,
    baseline: top + line.baseline,
    runs: line.runs.map((run2) => ({ ...run2, x: run2.x + x, baseline: run2.baseline + top })),
    backgrounds: line.backgrounds.map((rect) => ({ ...rect, x: rect.x + x, y: rect.y + top })),
    lines: line.lines.map((rect) => ({ ...rect, x: rect.x + x, y: rect.y + top })),
    links: line.links.map((link) => ({ ...link, x: link.x + x, y: link.y + top })),
    labels: line.labels.map((label) => ({
      ...label,
      baseline: label.baseline + top,
      runs: label.runs.map((run2) => ({ ...run2, baseline: run2.baseline + label.baseline + top }))
    })),
    image: line.image === null ? null : { ...line.image, x: line.image.x + x, y: line.image.y + top },
    artifact
  };
}
var NO_FRAMES = [];
var EPSILON = 1e-6;
var NOTE_SEPARATOR = 10;
var NOTE_RULE_WIDTH = 72;
var NOTE_RULE_HEIGHT = 0.5;
var NOTE_GAP = 2;
var NOTE_CARRY_SHARE = 0.5;
function stackHeight(stack, from, to) {
  if (to <= from) {
    return 0;
  }
  const first = stack.items[from];
  const last = stack.items[to - 1];
  return last.y + last.height + last.lead - (first.y - first.lead);
}
function addFrameRects(list, frame, extent) {
  const { style } = frame;
  const height = extent.bottom - extent.top;
  if (style.fill !== null || style.border !== null) {
    list.push({
      x: frame.x,
      y: extent.top,
      width: frame.width,
      height,
      fill: style.fill,
      stroke: style.border
    });
  }
  if (style.bar !== null) {
    list.push({
      x: frame.rtl === true ? frame.x + frame.width - style.barWidth : frame.x,
      y: extent.top,
      width: style.barWidth,
      height,
      fill: style.bar,
      stroke: null
    });
  }
}
var PageSink = class {
  pages = [];
  /** Whether the layout must stop for a pause of the export. A table stops between two rows. */
  due = () => false;
  #body;
  #footer;
  #destinations;
  #placed = /* @__PURE__ */ new Set();
  #slots = [];
  #borders = [];
  #lines = [];
  #pageDestinations = [];
  #outline = [];
  #extents = /* @__PURE__ */ new Map();
  /** The footnotes of the document, and whether each one has a place. */
  #notes = [];
  #started = [];
  /** The parts of the notes of the page, and their height with the short line, or 0. */
  #pieces = [];
  #noteHeight = 0;
  /** The parts of the notes that continue on the next page. */
  #carry = [];
  /** The notes of references in a table, which wait for the end of the table on the page. */
  #deferred = [];
  /** Whether a line holds back the notes of its references: a line of a table. */
  deferNotes = false;
  /** Puts the lines of a part of a note at the foot of the page. The layout gives it. */
  placeNote = () => {
  };
  /** Whether the bar of the short line is on the right: a document from right to left. */
  rtl = false;
  /** Called at the end of each page with the number of pages. It can throw to stop the layout. */
  onPage = () => {
  };
  /** The last line of each entry of a table of contents, for its page number. */
  tocMarks = [];
  constructor(body, footer, destinations) {
    this.#body = body;
    this.#footer = footer;
    this.#destinations = destinations;
  }
  /** Whether the page has no content. */
  get empty() {
    return this.#lines.length === 0 && this.#borders.length === 0 && this.#slots.length === 0 && this.#pieces.length === 0;
  }
  /** Sets the footnotes of the document. */
  setNotes(notes) {
    this.#notes = notes;
    this.#started = new Array(notes.length).fill(false);
  }
  /** The bottom of the room of the text: the body less the notes of the page. */
  get bottom() {
    return this.#body.y + this.#body.height - this.#noteHeight;
  }
  /**
   * The height that the new notes of a line need on the page: each note in full, but only the
   * first line of the last one. Also the short line when the page has no note yet and `counted` is
   * `false`.
   */
  noteNeed(line, counted) {
    let before = 0;
    let full = 0;
    let first = 0;
    for (const note of line.notes) {
      if (!this.#started[note] && note < this.#notes.length) {
        if (this.#carry.length > 0) {
          return Infinity;
        }
        const stack = this.#notes[note].stack;
        before += full;
        full = stackHeight(stack, 0, stack.items.length) + NOTE_GAP;
        first = stackHeight(stack, 0, 1) + NOTE_GAP;
      }
    }
    const need = before + first;
    return need > 0 && this.#noteHeight === 0 && !counted ? need + NOTE_SEPARATOR : need;
  }
  /**
   * Gives the new notes their parts on the page, below the content that ends at `after`. The notes
   * take the lines that fit in their order. The first note that does not fit in full continues on
   * the next page, and each note after it waits there, so the parts of two notes never mix.
   */
  #startNotes(notes, after) {
    let fresh = null;
    for (const note of notes) {
      if (!this.#started[note] && note < this.#notes.length) {
        this.#started[note] = true;
        fresh ??= [];
        fresh.push(note);
      }
    }
    if (fresh === null) {
      return;
    }
    const separator = this.#noteHeight === 0 ? NOTE_SEPARATOR : 0;
    let room = this.#body.y + this.#body.height - this.#noteHeight - separator - after;
    let added = 0;
    let blocked = this.#carry.length > 0;
    for (const note of fresh) {
      const stack = this.#notes[note].stack;
      const length = stack.items.length;
      let to = 0;
      if (!blocked && length > 0 && stackHeight(stack, 0, 1) + NOTE_GAP <= room + EPSILON) {
        to = 1;
        while (to < length && stackHeight(stack, 0, to + 1) + NOTE_GAP <= room + EPSILON) {
          to += 1;
        }
        this.#pieces.push({ note, from: 0, to });
        const height = stackHeight(stack, 0, to) + NOTE_GAP;
        room -= height;
        added += height;
      }
      if (to < length) {
        blocked = true;
        this.#carry.push({ note, from: to, to: length });
      }
    }
    if (added > 0) {
      this.#noteHeight += separator + added;
    }
  }
  /** Gives the notes that a table held back their parts, below the table piece that ends at `after`. */
  flushNotes(after) {
    if (this.#deferred.length > 0) {
      const notes = this.#deferred;
      this.#deferred = [];
      this.#startNotes(notes, after);
    }
  }
  /**
   * Gives the notes that continue from the page before their parts at the top of the notes. They
   * take `share` of the body at most, so the page keeps room for text. One part always goes.
   */
  #continueNotes(share) {
    const carry = this.#carry;
    if (carry.length === 0) {
      return;
    }
    this.#carry = [];
    let room = this.#body.height * share - NOTE_SEPARATOR;
    let blocked = false;
    for (const part of carry) {
      const stack = this.#notes[part.note].stack;
      const length = stack.items.length;
      if (blocked) {
        this.#carry.push({ note: part.note, from: part.from, to: length });
        continue;
      }
      let to = part.from;
      while (to < length) {
        const more = stackHeight(stack, part.from, to + 1) - stackHeight(stack, part.from, to);
        if (more > room + EPSILON && !(this.#pieces.length === 0 && to === part.from)) {
          break;
        }
        room -= more;
        to += 1;
      }
      if (to > part.from) {
        this.#pieces.push({ note: part.note, from: part.from, to });
        room -= NOTE_GAP;
      }
      if (to < length) {
        blocked = true;
        this.#carry.push({ note: part.note, from: to, to: length });
      }
    }
    let height = 0;
    for (const piece of this.#pieces) {
      height += stackHeight(this.#notes[piece.note].stack, piece.from, piece.to) + NOTE_GAP;
    }
    this.#noteHeight = height > 0 ? height + NOTE_SEPARATOR : 0;
  }
  /** Whether parts of notes wait for a next page. */
  get notesLeft() {
    return this.#carry.length > 0 || this.#deferred.length > 0;
  }
  /** Places the notes of the page at the foot of the body: the short line, then each part. */
  #placeNotes() {
    if (this.#pieces.length === 0) {
      return;
    }
    const body = this.#body;
    const top = body.y + body.height - this.#noteHeight;
    const ruleY = top + NOTE_SEPARATOR / 2 - NOTE_RULE_HEIGHT / 2;
    const ruleWidth = Math.min(NOTE_RULE_WIDTH, body.width);
    this.#lines.push({
      y: ruleY,
      height: NOTE_RULE_HEIGHT,
      baseline: ruleY,
      runs: [],
      backgrounds: [],
      lines: [
        {
          kind: "rule",
          x: this.rtl ? body.x + body.width - ruleWidth : body.x,
          y: ruleY,
          width: ruleWidth,
          height: NOTE_RULE_HEIGHT,
          color: "#000000"
        }
      ],
      links: [],
      labels: [],
      image: null,
      artifact: false
    });
    let y = top + NOTE_SEPARATOR;
    for (const piece of this.#pieces) {
      const note = this.#notes[piece.note];
      if (piece.from === 0 && !this.#placed.has(note.destination)) {
        this.#placed.add(note.destination);
        this.#pageDestinations.push({ name: note.destination, x: body.x, y });
      }
      this.placeNote(note.stack, piece.from, piece.to, y);
      y += stackHeight(note.stack, piece.from, piece.to) + NOTE_GAP;
    }
  }
  /** Reserves a place in the frames, and returns it. */
  reserve() {
    this.#slots.push([]);
    return this.#slots.length - 1;
  }
  /** Puts a rectangle into a place of the frames. */
  fill(slot, rect) {
    this.#slots[slot].push(rect);
  }
  /** Adds a line of a table. */
  border(rect) {
    this.#borders.push(rect);
  }
  /**
   * Grows the frames of a block over the content from `top` to `bottom`. `first` and `last` tell
   * whether the content has the start and the end of the block. Returns the frames that start on
   * the page.
   */
  extend(block, first, last, top, bottom) {
    let created = null;
    for (const frame of block.frames) {
      const frameTop = first && block.opens.includes(frame) ? top - paddingTo(block.opens, frame) : top - frame.padding;
      const frameBottom = last && block.closes.includes(frame) ? bottom + paddingTo(block.closes, frame) : bottom + frame.padding;
      const extent = this.#extents.get(frame);
      if (extent === void 0) {
        this.#extents.set(frame, { top: frameTop, bottom: frameBottom, slot: this.reserve() });
        created ??= [];
        created.push(frame);
      } else {
        extent.bottom = Math.max(extent.bottom, frameBottom);
      }
    }
    return created ?? NO_FRAMES;
  }
  /** Removes frames that `extend` started, for content that goes to the next page. */
  forget(frames) {
    for (const frame of frames) {
      this.#extents.delete(frame);
    }
  }
  #addDestination(name, x, top) {
    const destination = this.#destinations.get(name);
    if (destination !== void 0 && !this.#placed.has(destination)) {
      this.#placed.add(destination);
      this.#pageDestinations.push({ name: destination, x, y: top });
    }
  }
  /**
   * Places the line `index` of a flow block with its top at `y`. A line that repeats content has no
   * destination and no outline item.
   */
  line(block, index, y, artifact = false) {
    const line = block.lines[index];
    if (!artifact && line.notes.length > 0) {
      if (this.deferNotes) {
        this.#deferred.push(...line.notes);
      } else {
        this.#startNotes(line.notes, y + line.height);
      }
    }
    if (!artifact) {
      if (index === 0) {
        for (const name of block.anchors) {
          this.#addDestination(name, block.x, y);
        }
        if (block.heading !== null) {
          this.#outline.push({ ...block.heading, x: block.x, y });
        }
      }
      for (const anchor of line.anchors) {
        this.#addDestination(anchor.name, block.x + anchor.x, y);
      }
    }
    this.extend(block, index === 0, index === block.lines.length - 1, y, y + line.height);
    if (block.toc !== void 0 && !artifact && index === block.lines.length - 1) {
      this.tocMarks.push({ page: this.pages.length, line: this.#lines.length, mark: block.toc });
    }
    this.#lines.push(placeLine(line, block.x, y, artifact));
  }
  /** Ends the page. The next page starts with the notes that continue. */
  close(share = NOTE_CARRY_SHARE) {
    this.#placeNotes();
    for (const [frame, extent] of this.#extents) {
      addFrameRects(this.#slots[extent.slot], frame, extent);
    }
    this.pages.push({
      body: this.#body,
      footer: this.#footer,
      frames: this.#slots.flat(),
      borders: this.#borders,
      lines: this.#lines,
      destinations: this.#pageDestinations,
      outline: this.#outline
    });
    this.#slots = [];
    this.#borders = [];
    this.#lines = [];
    this.#pageDestinations = [];
    this.#outline = [];
    this.#extents = /* @__PURE__ */ new Map();
    this.#pieces = [];
    this.#noteHeight = 0;
    this.onPage(this.pages.length);
    this.#continueNotes(share);
  }
  /** Ends the last page, and adds pages for the notes that continue. */
  finish() {
    if (this.#deferred.length > 0) {
      this.flushNotes(this.bottom);
    }
    if (!this.empty || this.pages.length === 0) {
      this.close(1);
    }
    while (!this.empty) {
      this.close(1);
    }
  }
};

// src/layout/text.ts
import { LineBreaker } from "linebreak";
var SCRIPT_SCALE = 0.7;
var SUPERSCRIPT_SHIFT = 0.35;
var SUBSCRIPT_SHIFT = 0.15;
var UNDERLINE_OFFSET = 0.1;
var STRIKE_OFFSET = 0.28;
var DECORATION_THICKNESS = 0.05;
var MIN_DECORATION_THICKNESS = 0.5;
var CODE_BACKGROUND = "#EEEEEE";
var BLACK = "#000000";
var TAB_SPACES = "    ";
var EPSILON2 = 1e-6;
var LINE_FEED2 = 10;
var SPACE = 32;
var NO_BREAK_SPACE = 160;
var WHITE_SPACE = /\s+/g;
var MAX_TITLE = 500;
var DROPPED = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g;
var INVISIBLE = /[\u00AD\u061C\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g;
var HAS_INVISIBLE = new RegExp(INVISIBLE.source);
var INVISIBLE_SPLIT = new RegExp(`(${INVISIBLE.source})`, "g");
var SOFT_HYPHEN = 173;
var HYPHEN = "-";
var MAYBE_NOT_TEXT = /[\uD800-\uDFFF\uFDD0-\uFDEF\uFFFE\uFFFF]/;
var NOT_TEXT = /[\p{Cs}\p{Noncharacter_Code_Point}]/gu;
var REPLACEMENT = "\uFFFD";
var LINE_BREAKS = /\r\n|[\r\u2028\u2029]/g;
var TABS = /\t/g;
var segmenter;
function graphemes() {
  if (segmenter === void 0) {
    const Segmenter = Intl.Segmenter;
    segmenter = typeof Segmenter === "function" ? new Segmenter(void 0, { granularity: "grapheme" }) : null;
  }
  return segmenter;
}
var JOINERS = /[\u200D\u2060]/;
function withoutInvisible(slice) {
  let text = "";
  let joins = null;
  for (const part of slice.split(INVISIBLE_SPLIT)) {
    if (part.length === 1 && HAS_INVISIBLE.test(part)) {
      if (JOINERS.test(part)) {
        joins ??= [];
        joins.push(text.length);
      }
    } else {
      text += part;
    }
  }
  return { text, joins };
}
function clusterEnds(text, joins) {
  const ends = [];
  const found = graphemes();
  if (found !== null) {
    let first = true;
    for (const part of found.segment(text)) {
      if (!first) {
        ends.push(part.index);
      }
      first = false;
    }
  } else {
    for (let i = 0; i < text.length; ) {
      i += text.codePointAt(i) > 65535 ? 2 : 1;
      if (i < text.length) {
        ends.push(i);
      }
    }
  }
  ends.push(text.length);
  return joins === null ? ends : ends.filter((end) => !joins.includes(end));
}
function plainText(content) {
  let text = "";
  for (const inline of content) {
    if (inline.kind === "text") {
      text += inline.text;
    } else if (inline.kind === "break") {
      text += " ";
    } else if (inline.kind === "link") {
      text += plainText(inline.content);
    } else if (inline.kind === "noteRef") {
      text += inline.label;
    }
    if (text.length > MAX_TITLE * 4) {
      break;
    }
  }
  return text.replace(NOT_TEXT, REPLACEMENT).replace(DROPPED, "").replace(INVISIBLE, "").replace(WHITE_SPACE, " ").trim().slice(0, MAX_TITLE);
}
function cleanText(text) {
  const clean = text.replace(LINE_BREAKS, "\n").replace(TABS, TAB_SPACES).replace(DROPPED, "").normalize("NFC");
  return MAYBE_NOT_TEXT.test(clean) ? clean.replace(NOT_TEXT, REPLACEMENT) : clean;
}
function addElement(context, parent, role, values) {
  const id = context.elements.length;
  context.elements.push({
    id,
    parent,
    role,
    level: 0,
    lang: null,
    url: null,
    destination: null,
    title: null,
    alt: null,
    actualText: null,
    numbering: null,
    cell: null,
    members: null,
    notes: null,
    ...values
  });
  return id;
}
function addBlockElement(context, parent, role, values = {}) {
  return addElement(context, parent, role, values);
}
function flatten(block, context) {
  const flat = { text: "", segments: [], anchors: [], notes: [] };
  const style = block.style;
  let lastKey = "";
  let lastElement = -1;
  const add = (run2, link, note = -1) => {
    const runStyle = run2.style;
    const text = run2.kind === "break" ? "\n" : cleanText(run2.text);
    if (text === "") {
      return;
    }
    const parent = link === -1 ? block.element : link;
    let element = parent;
    if (runStyle.code || runStyle.lang !== null) {
      const key = `${link} ${runStyle.code} ${runStyle.lang}`;
      if (key !== lastKey) {
        lastKey = key;
        lastElement = addElement(context, parent, runStyle.code ? "code" : "span", {
          lang: runStyle.lang
        });
      }
      element = lastElement;
    } else {
      lastKey = "";
    }
    const start = flat.text.length;
    flat.text += text;
    flat.segments.push({
      start,
      end: flat.text.length,
      info: runInfo(runStyle, style, context, element, link, note)
    });
  };
  for (const inline of block.content) {
    if (inline.kind === "link") {
      const destination = inline.anchor === null ? void 0 : block.destinations.get(inline.anchor);
      const usable = inline.url !== null || destination !== void 0;
      const link = usable ? addElement(context, block.element, "link", {
        url: destination === void 0 ? inline.url : null,
        destination: destination ?? null,
        title: inline.title === null ? plainText(inline.content) : inline.title.slice(0, MAX_TITLE)
      }) : -1;
      lastKey = "";
      for (const run2 of inline.content) {
        add(run2, link);
      }
      lastKey = "";
    } else if (inline.kind === "anchor") {
      flat.anchors.push({ offset: flat.text.length, name: inline.name });
    } else if (inline.kind === "noteRef") {
      const destination = context.noteTargets[inline.note];
      let link = -1;
      if (destination !== void 0) {
        const reference = addElement(context, block.element, "reference", {});
        link = addElement(context, reference, "link", { destination, title: inline.title });
        flat.notes.push(inline.note);
      }
      lastKey = "";
      add({ kind: "text", text: inline.label, style: inline.style }, link, inline.note);
      lastKey = "";
    } else {
      add(inline, -1);
    }
  }
  return flat;
}
function runInfo(run2, block, context, element, link, note) {
  const base = run2.size ?? block.size;
  const script = run2.verticalAlign !== "baseline";
  let shift = 0;
  if (run2.verticalAlign === "superscript") {
    shift = -SUPERSCRIPT_SHIFT * base;
  } else if (run2.verticalAlign === "subscript") {
    shift = SUBSCRIPT_SHIFT * base;
  }
  return {
    face: context.chooser.face(
      run2.code && run2.family === null ? context.codeFamily : run2.family,
      run2.bold,
      run2.italic
    ),
    bold: run2.bold,
    italic: run2.italic,
    size: script ? base * SCRIPT_SCALE : base,
    shift,
    color: run2.color ?? BLACK,
    element,
    link,
    underline: run2.underline,
    strike: run2.strike,
    background: run2.highlight ?? (run2.code ? CODE_BACKGROUND : null),
    backgroundKind: run2.highlight === null && run2.code ? "code" : "highlight",
    note
  };
}
function isSpaceCode(code) {
  return code === SPACE || code === LINE_FEED2;
}
function isPlainSpace(code) {
  return code === SPACE || code === LINE_FEED2 || code === NO_BREAK_SPACE || code === SOFT_HYPHEN || code === 1564 || code >= 8203 && code <= 8207 || code >= 8234 && code <= 8238 || code >= 8288 && code <= 8292 || code >= 8294 && code <= 8297 || code === 65279;
}
function rtlScript(code) {
  if (code < 1424) {
    return 0;
  }
  if (code < 1536 || code >= 64285 && code < 64336) {
    return 1;
  }
  if (code < 1792 || code >= 1872 && code < 1920 || code >= 2208 && code < 2304) {
    return 2;
  }
  if (code < 1872) {
    return 3;
  }
  if (code >= 1920 && code < 1984) {
    return 4;
  }
  if (code >= 1984 && code < 2048) {
    return 5;
  }
  return code >= 64336 && code < 65024 || code >= 65136 && code < 65280 ? 2 : 0;
}
function piecesOf(flat, context, levels) {
  const { measurer, chooser } = context;
  const text = flat.text;
  const invisible = HAS_INVISIBLE.test(text);
  const breaks = [];
  const forced = [];
  const breaker = new LineBreaker(text);
  for (let found = breaker.nextBreak(); found !== null; found = breaker.nextBreak()) {
    breaks.push(found.position);
    forced.push(found.required);
  }
  let nextBreak = 0;
  const pieces = [];
  let anchorIndex = 0;
  let pendingAnchors = null;
  const takeAnchors = (offset) => {
    while (anchorIndex < flat.anchors.length && flat.anchors[anchorIndex].offset <= offset) {
      pendingAnchors ??= [];
      pendingAnchors.push(flat.anchors[anchorIndex].name);
      anchorIndex += 1;
    }
  };
  const push = (from, to, font, missing, level, info, isBreak, isForced) => {
    takeAnchors(from);
    let inkEnd = to;
    while (inkEnd > from && isSpaceCode(text.charCodeAt(inkEnd - 1))) {
      inkEnd -= 1;
    }
    const add = (start, end, space, last) => {
      const slice = text.slice(start, end);
      let drawn = slice.charCodeAt(slice.length - 1) === LINE_FEED2 ? slice.slice(0, -1) : slice;
      let joins = null;
      if (invisible) {
        ({ text: drawn, joins } = withoutInvisible(drawn));
      }
      const rtl = level % 2 === 1;
      const actual = rtl ? drawn : null;
      if (rtl) {
        drawn = mirrorText(drawn);
      }
      const hyphen = last && isBreak && !isForced && text.charCodeAt(end - 1) === SOFT_HYPHEN ? measurer.width(font, HYPHEN, info.size, rtl) : 0;
      pieces.push({
        text: drawn,
        actual,
        level,
        font,
        missing,
        info,
        width: drawn === "" ? 0 : missing ? measurer.missingWidth(drawn, info.size) : measurer.width(font, drawn, info.size, rtl),
        space,
        breakAfter: last && isBreak,
        forced: last && isForced,
        hyphen,
        anchors: pendingAnchors,
        joins
      });
      pendingAnchors = null;
    };
    if (inkEnd > from) {
      add(from, inkEnd, false, inkEnd === to);
    }
    if (inkEnd < to) {
      add(inkEnd, to, true, true);
    }
  };
  const cutAtBreaks = (from, to, font, missing, level, info) => {
    let start = from;
    while (nextBreak < breaks.length && breaks[nextBreak] <= start) {
      nextBreak += 1;
    }
    while (nextBreak < breaks.length && breaks[nextBreak] < to) {
      push(start, breaks[nextBreak], font, missing, level, info, true, forced[nextBreak]);
      start = breaks[nextBreak];
      nextBreak += 1;
    }
    const isBreak = nextBreak < breaks.length && breaks[nextBreak] === to;
    push(start, to, font, missing, level, info, isBreak, isBreak && forced[nextBreak]);
  };
  for (const segment of flat.segments) {
    const info = segment.info;
    let from = segment.start;
    let font = -2;
    let missing = false;
    let level = 0;
    let script = 0;
    for (let i = segment.start; i < segment.end; ) {
      const code = text.codePointAt(i);
      const length = code > 65535 ? 2 : 1;
      let charFont;
      let charMissing;
      let charLevel = levels === null ? 0 : levels[i];
      let charScript = levels === null ? 0 : rtlScript(code);
      if (isPlainSpace(code)) {
        const keep = code > NO_BREAK_SPACE && font !== -2;
        charFont = keep ? font : info.face;
        charMissing = keep && missing;
        if (keep) {
          charLevel = level;
        }
      } else {
        const found = chooser.faceFor(info.face, code, info.bold, info.italic);
        charMissing = found === -1;
        charFont = charMissing ? info.face : found;
        if (charMissing) {
          const char = text.slice(i, i + length);
          if (!context.missing.has(char)) {
            context.missing.add(char);
            context.missingList.push(char);
          }
        }
      }
      if (charScript === 0) {
        charScript = script;
      }
      if (font === -2) {
        font = charFont;
        missing = charMissing;
        level = charLevel;
        script = charScript;
      } else if (charFont !== font || charMissing !== missing || charLevel !== level || charScript !== script) {
        cutAtBreaks(from, i, font, missing, level, info);
        from = i;
        font = charFont;
        missing = charMissing;
        level = charLevel;
        script = charScript;
      }
      i += length;
    }
    if (from < segment.end) {
      cutAtBreaks(from, segment.end, font, missing, level, info);
    }
  }
  takeAnchors(text.length);
  if (pendingAnchors !== null && pieces.length > 0) {
    const last = pieces[pieces.length - 1];
    last.anchors = [...last.anchors ?? [], ...pendingAnchors];
  }
  return pieces;
}
var NO_NOTES = [];
function layoutText(block, width, context, firstIndent = 0) {
  const flat = flatten(block, context);
  const rtl = block.style.direction === "rtl";
  const levels = rtl || hasRTL(flat.text) ? bidiLevels(flat.text, rtl) : null;
  const pieces = piecesOf(flat, context, levels);
  const strut = strutOf(block.style, context);
  const align = block.style.align;
  const lines = [];
  let line = [];
  let lineStart = firstIndent;
  let x = firstIndent;
  const finish = (hyphenate = false, justify = false) => {
    const last = line[line.length - 1];
    if (hyphenate && last !== void 0 && last.piece.hyphen > 0 && last.text === last.piece.text && x + last.piece.hyphen <= width + EPSILON2) {
      line[line.length - 1] = {
        ...last,
        text: last.text + HYPHEN,
        actual: last.actual === null ? null : last.actual + HYPHEN,
        width: last.width + last.piece.hyphen
      };
    }
    lines.push(
      lineBox(line, strut, context, lineStart, width, justify ? align : lastAlign(align), rtl)
    );
    line = [];
    lineStart = 0;
    x = 0;
  };
  let word = [];
  let wordInk = 0;
  let wordWidth = 0;
  const breakPiece = (piece, start) => {
    let left = start;
    if (piece.space || left + piece.width <= width + EPSILON2) {
      line.push({ piece, text: piece.text, actual: piece.actual, width: piece.width });
      return left + piece.width;
    }
    const { text, actual } = piece;
    const rtlPiece = actual !== null;
    const ends = clusterEnds(text, piece.joins);
    let from = 0;
    let chunk = 0;
    let i = 0;
    for (let k = 0; k < ends.length; k += 1) {
      const end = ends[k];
      const charWidth = piece.missing ? context.measurer.missingWidth(text.slice(i, end), piece.info.size) : context.measurer.width(piece.font, text.slice(i, end), piece.info.size, rtlPiece);
      if (left + chunk + charWidth > width + EPSILON2 && (i > from || line.length > 0)) {
        if (i > from) {
          line.push({
            piece,
            text: text.slice(from, i),
            actual: actual === null ? null : actual.slice(from, i),
            width: chunk
          });
        }
        x = left + chunk;
        finish(true, true);
        left = 0;
        from = i;
        chunk = 0;
      }
      chunk += charWidth;
      i = end;
    }
    line.push({
      piece,
      text: text.slice(from),
      actual: actual === null ? null : actual.slice(from),
      width: chunk
    });
    return left + chunk;
  };
  const placeWord = (forced) => {
    const hyphen = word[word.length - 1].hyphen;
    if (line.length > 0 && x + wordInk + hyphen > width + EPSILON2 && wordInk > 0) {
      finish(true, true);
    }
    if (x + wordInk > width + EPSILON2) {
      for (const piece of word) {
        x = breakPiece(piece, x);
      }
    } else {
      for (const piece of word) {
        line.push({ piece, text: piece.text, actual: piece.actual, width: piece.width });
        x += piece.width;
      }
    }
    word = [];
    wordInk = 0;
    wordWidth = 0;
    if (forced) {
      finish();
    }
  };
  for (const piece of pieces) {
    word.push(piece);
    wordWidth += piece.width;
    if (!piece.space) {
      wordInk = wordWidth;
    }
    if (piece.breakAfter || piece === pieces[pieces.length - 1]) {
      placeWord(piece.forced);
    }
  }
  if (line.length > 0 || lines.length === 0 || pieces[pieces.length - 1]?.forced) {
    finish();
  }
  return {
    lines,
    anchors: pieces.length === 0 ? flat.anchors.map((anchor) => anchor.name) : [],
    notes: flat.notes
  };
}
function lastAlign(align) {
  return align === "justify" ? "left" : align;
}
function strutOf(style, context) {
  const face = context.chooser.face(null, false, false);
  const extent = extentOf(context.measurer, face, style.size, style.lineHeight, 0);
  return { top: extent.top, bottom: extent.bottom, lineHeight: style.lineHeight };
}
function extentOf(measurer, font, size, lineHeight, shift) {
  const metrics = measurer.metrics(font);
  const ascent = metrics.ascent * size;
  const descent = metrics.descent * size;
  const half = (size * lineHeight - ascent - descent) / 2;
  return { top: ascent + half - shift, bottom: descent + half + shift };
}
function addRect(list, rect) {
  const last = list[list.length - 1];
  if (last !== void 0 && last.kind === rect.kind && last.color === rect.color && Math.abs(last.y - rect.y) < EPSILON2 && Math.abs(last.height - rect.height) < EPSILON2) {
    if (Math.abs(last.x + last.width - rect.x) < EPSILON2) {
      list[list.length - 1] = { ...last, width: rect.x + rect.width - last.x };
      return;
    }
    if (Math.abs(rect.x + rect.width - last.x) < EPSILON2) {
      list[list.length - 1] = { ...last, x: rect.x, width: last.x + last.width - rect.x };
      return;
    }
  }
  list.push(rect);
}
function positionsOf(placed, end, indent, width, align, rtl) {
  const count = placed.length;
  const xs = new Array(count);
  let content = 0;
  let mixed = false;
  for (let i = 0; i < end; i += 1) {
    content += placed[i].width;
    mixed ||= placed[i].piece.level !== 0;
  }
  let order = null;
  if (mixed) {
    const levels = [];
    for (let i = 0; i < end; i += 1) {
      levels.push(placed[i].piece.level);
    }
    order = visualOrder(levels);
  }
  const low = rtl ? 0 : indent;
  const high = rtl ? width - indent : width;
  const room = high - low - content;
  let left = low;
  if (width !== Infinity && room > EPSILON2) {
    if (align === "center") {
      left = low + room / 2;
    } else if (align === "right") {
      left = high - content;
    }
  } else if (width !== Infinity && rtl) {
    left = high - content;
  }
  let extras = null;
  let extra = 0;
  if (align === "justify" && width !== Infinity && room > EPSILON2) {
    let gaps = 0;
    for (let k = 1; k < end; k += 1) {
      if (placed[order === null ? k : order[k]].piece.space) {
        gaps += 1;
      }
    }
    if (gaps > 0) {
      extra = room / gaps;
      extras = new Array(count).fill(0);
    }
  }
  let x = left;
  for (let k = 0; k < end; k += 1) {
    const index = order === null ? k : order[k];
    xs[index] = x;
    x += placed[index].width;
    if (extras !== null && k > 0 && placed[index].piece.space) {
      extras[index] = extra;
      x += extra;
    }
  }
  let hang = rtl ? left : x;
  for (let i = end; i < count; i += 1) {
    if (rtl) {
      hang -= placed[i].width;
      xs[i] = hang;
    } else {
      xs[i] = hang;
      hang += placed[i].width;
    }
  }
  return { xs, extras };
}
function lineBox(placed, strut, context, indent, width, align, rtl) {
  const { measurer } = context;
  let end = placed.length;
  while (end > 0 && placed[end - 1].piece.space) {
    end -= 1;
  }
  const { xs, extras } = positionsOf(placed, end, indent, width, align, rtl);
  let top = strut.top;
  let bottom = strut.bottom;
  for (let i = 0; i < end; i += 1) {
    const { info, font } = placed[i].piece;
    const extent = extentOf(measurer, font, info.size, strut.lineHeight, info.shift);
    top = Math.max(top, extent.top);
    bottom = Math.max(bottom, extent.bottom);
  }
  const baseline = top;
  const runs = [];
  const runLevels = [];
  const backgrounds = [];
  const lines = [];
  const links = [];
  const anchors = [];
  let notes = null;
  for (let i = 0; i < placed.length; i += 1) {
    const { piece, text, width: pieceWidth } = placed[i];
    const x = xs[i];
    const covered = pieceWidth + (extras === null ? 0 : extras[i]);
    const rtlPiece = piece.level % 2 === 1;
    if (piece.anchors !== null) {
      for (const name of piece.anchors) {
        anchors.push({ name, x: rtlPiece ? x + pieceWidth : x });
      }
    }
    if (piece.info.note !== -1 && (notes === null || !notes.includes(piece.info.note))) {
      notes ??= [];
      notes.push(piece.info.note);
    }
    if (text === "") {
      continue;
    }
    const { info, font } = piece;
    const runBaseline = baseline + info.shift;
    const last = runs[runs.length - 1];
    const actual = placed[i].actual;
    if (last !== void 0 && runLevels[runLevels.length - 1] === piece.level && last.font === font && last.size === info.size && last.color === info.color && last.element === info.element && last.missing === piece.missing && last.baseline === runBaseline && Math.abs(rtlPiece ? x + pieceWidth - last.x : last.x + last.width - x) < EPSILON2) {
      runs[runs.length - 1] = {
        ...last,
        x: rtlPiece ? x : last.x,
        text: last.text + text,
        actualText: last.actualText === null || actual === null ? null : last.actualText + actual,
        width: last.width + pieceWidth
      };
    } else {
      runs.push({
        x,
        text,
        font,
        size: info.size,
        color: info.color,
        element: info.element,
        baseline: runBaseline,
        width: pieceWidth,
        missing: piece.missing,
        rtl: rtlPiece,
        actualText: actual
      });
      runLevels.push(piece.level);
    }
    if (i >= end) {
      continue;
    }
    if (info.background !== null) {
      const metrics = measurer.metrics(font);
      addRect(backgrounds, {
        kind: info.backgroundKind,
        x,
        y: runBaseline - metrics.ascent * info.size,
        width: covered,
        height: (metrics.ascent + metrics.descent) * info.size,
        color: info.background
      });
    }
    const thickness = Math.max(MIN_DECORATION_THICKNESS, DECORATION_THICKNESS * info.size);
    if (info.underline) {
      addRect(lines, {
        kind: "underline",
        x,
        y: runBaseline + UNDERLINE_OFFSET * info.size,
        width: covered,
        height: thickness,
        color: info.color
      });
    }
    if (info.strike) {
      addRect(lines, {
        kind: "strike",
        x,
        y: runBaseline - STRIKE_OFFSET * info.size - thickness / 2,
        width: covered,
        height: thickness,
        color: info.color
      });
    }
    if (info.link !== -1) {
      const lastLink = links[links.length - 1];
      if (lastLink !== void 0 && lastLink.element === info.link) {
        if (Math.abs(lastLink.x + lastLink.width - x) < EPSILON2) {
          links[links.length - 1] = { ...lastLink, width: x + covered - lastLink.x };
          continue;
        }
        if (Math.abs(x + covered - lastLink.x) < EPSILON2) {
          links[links.length - 1] = {
            ...lastLink,
            x,
            width: lastLink.x + lastLink.width - x
          };
          continue;
        }
      }
      links.push({ element: info.link, x, y: 0, width: covered, height: top + bottom });
    }
  }
  return {
    height: top + bottom,
    baseline,
    runs,
    backgrounds,
    lines,
    links,
    anchors,
    labels: [],
    image: null,
    notes: notes ?? NO_NOTES
  };
}

// src/layout/table.ts
var MAX_COLUMNS = 1e3;
var MAX_WIDTH = 1e5;
var MIN_COLUMN_WIDTH = 18;
var ROW_START_LINES = 2;
var EPSILON3 = 1e-6;
var ALIGN = { top: 0, middle: 0.5, bottom: 1 };
function spanOf(value) {
  if (!Number.isFinite(value) || value < 1) {
    return value === Infinity ? MAX_COLUMNS : 1;
  }
  return Math.min(Math.floor(value), MAX_COLUMNS);
}
function gridOf(table) {
  const rowCount = table.rows.length;
  const busy = [];
  const owner = [];
  const placed = [];
  let width = 0;
  for (let r = 0; r < rowCount; r += 1) {
    const list = [];
    placed.push(list);
    let col = 0;
    let last = null;
    for (const cell of table.rows[r].cells) {
      while (col < MAX_COLUMNS && (busy[col] ?? 0) > r) {
        col += 1;
      }
      if (col >= MAX_COLUMNS) {
        (last ?? owner[MAX_COLUMNS - 1]).extra.push(cell);
        continue;
      }
      const span = spanOf(cell.colSpan);
      let colSpan = 1;
      while (colSpan < span && col + colSpan < MAX_COLUMNS && (busy[col + colSpan] ?? 0) <= r) {
        colSpan += 1;
      }
      const rowSpan = Math.min(spanOf(cell.rowSpan), rowCount - r);
      const item = { source: cell, row: r, col, rowSpan, colSpan, extra: [] };
      for (let c = col; c < col + colSpan; c += 1) {
        busy[c] = r + rowSpan;
        owner[c] = item;
      }
      list.push(item);
      last = item;
      col += colSpan;
      width = Math.max(width, col);
    }
  }
  if (width === 0) {
    return null;
  }
  const cells = [];
  const until = new Array(width).fill(0);
  for (let r = 0; r < rowCount; r += 1) {
    const list = placed[r];
    for (const item of list) {
      for (let c2 = item.col; c2 < item.col + item.colSpan; c2 += 1) {
        until[c2] = r + item.rowSpan;
      }
    }
    let next = 0;
    let c = 0;
    while (c < width) {
      if (until[c] > r) {
        while (next < list.length && list[next].col <= c) {
          cells.push(list[next]);
          next += 1;
        }
        c += 1;
        continue;
      }
      const start = c;
      while (c < width && until[c] <= r) {
        c += 1;
      }
      cells.push({ source: null, row: r, col: start, rowSpan: 1, colSpan: c - start, extra: [] });
    }
    while (next < list.length) {
      cells.push(list[next]);
      next += 1;
    }
  }
  return { width, rows: rowCount, cells };
}
function columnWidthsOf(widths, count, room, fill = false) {
  const own = widths !== null && widths.length === count ? widths : null;
  const result = [];
  let sum = 0;
  let missing = 0;
  for (let i = 0; i < count; i += 1) {
    const value = own === null ? null : own[i];
    const width = typeof value === "number" && value > 0 && !Number.isNaN(value) ? Math.min(value, MAX_WIDTH) : 0;
    result.push(width);
    sum += width;
    if (width === 0) {
      missing += 1;
    }
  }
  if (missing === 0) {
    if (!fill && sum <= room + EPSILON3) {
      let total = 0;
      for (let i = 0; i < count; i += 1) {
        total += Math.max(result[i], MIN_COLUMN_WIDTH);
      }
      if (total <= room + EPSILON3) {
        return result.map((width) => Math.max(width, MIN_COLUMN_WIDTH));
      }
    }
    const scale = room / sum;
    let fits = true;
    for (let i = 0; i < count; i += 1) {
      result[i] *= scale;
      fits &&= result[i] >= MIN_COLUMN_WIDTH - EPSILON3;
    }
    if (fits || count * MIN_COLUMN_WIDTH > room) {
      return fits ? result : result.fill(room / count);
    }
  } else {
    const share = Math.max(MIN_COLUMN_WIDTH, (room - sum) / missing);
    sum = 0;
    let fits = true;
    for (let i = 0; i < count; i += 1) {
      if (result[i] === 0) {
        result[i] = share;
      }
      sum += result[i];
      fits &&= result[i] >= MIN_COLUMN_WIDTH - EPSILON3;
    }
    if (fits && Math.abs(sum - room) < EPSILON3) {
      return result;
    }
  }
  if (count * MIN_COLUMN_WIDTH > room) {
    return result.fill(room / count);
  }
  let excess = 0;
  for (let i = 0; i < count; i += 1) {
    result[i] = Math.max(result[i], MIN_COLUMN_WIDTH) - MIN_COLUMN_WIDTH;
    excess += result[i];
  }
  const free = room - count * MIN_COLUMN_WIDTH;
  for (let i = 0; i < count; i += 1) {
    result[i] = MIN_COLUMN_WIDTH + (excess === 0 ? free / count : result[i] * free / excess);
  }
  return result;
}
function stackOf(blocks) {
  const items = [];
  let y = 0;
  let after = 0;
  let first = true;
  for (const block of blocks) {
    if (block.pageBreak || block.table === null && block.lines.length === 0) {
      continue;
    }
    if (!first) {
      y += Math.max(after, block.spaceBefore);
    }
    first = false;
    if (block.table !== null) {
      items.push({ kind: "table", y, height: block.table.height, table: block.table, lead: 0 });
      y += block.table.height;
    } else {
      y += sumPadding(block.opens);
      const lead = sumPadding(block.frames);
      for (let index = 0; index < block.lines.length; index += 1) {
        const height = block.lines[index].height;
        items.push({ kind: "line", y, height, block, index, lead });
        y += height;
      }
      y += sumPadding(block.closes);
    }
    after = block.spaceAfter;
  }
  let start = y;
  let lines = 0;
  for (const item of items) {
    if (item.kind === "table") {
      start = Math.min(y, item.y + item.table.start);
      break;
    }
    lines += 1;
    if (lines === ROW_START_LINES) {
      start = Math.min(y, item.y + item.height + item.lead);
      break;
    }
  }
  return { items, height: y, start };
}
function* flowTable(context, table, x, width, parent) {
  const grid = gridOf(table);
  if (grid === null) {
    return null;
  }
  const { style, layout } = table;
  const rtl = table.direction === "rtl";
  const space = layout ? width + 2 * style.paddingX : width;
  const origin = layout ? x - style.paddingX : x;
  const widths = columnWidthsOf(table.columnWidths, grid.width, space, layout);
  const offsets = [0];
  for (let i = 0; i < widths.length; i += 1) {
    offsets.push(offsets[i] + widths[i]);
  }
  const tableWidth = offsets[grid.width];
  const left = rtl ? origin + space - tableWidth : origin;
  const columnX = (col, end) => rtl ? left + tableWidth - offsets[end] : left + offsets[col];
  const tableElement = layout ? parent : context.element(parent, "table");
  const members = [];
  let caption = null;
  let captionGap = 0;
  if (table.caption !== null) {
    const result = context.flowCaption(table.caption, x, width, tableElement);
    members.push(result.element);
    caption = stackOf(result.blocks);
    captionGap = table.caption.style.spaceAfter;
  }
  const { cells, rows } = grid;
  let headerRows = 0;
  for (let index = 0, r = 0; r < rows; r += 1) {
    let all = true;
    let own = 0;
    while (index < cells.length && cells[index].row === r) {
      const source = cells[index].source;
      if (source !== null) {
        own += 1;
        all &&= source.header;
      }
      index += 1;
    }
    if (!all || own === 0) {
      break;
    }
    headerRows = r + 1;
  }
  let repeatRows = 0;
  let reach = 0;
  for (let index = 0; index < cells.length && cells[index].row < headerRows; index += 1) {
    const cell = cells[index];
    reach = Math.max(reach, cell.row + cell.rowSpan);
    const next = cells[index + 1];
    if ((next === void 0 || next.row !== cell.row) && reach <= cell.row + 1) {
      repeatRows = cell.row + 1;
    }
  }
  const padY = style.paddingY;
  const boxes = [];
  const rowStart = [];
  const elementOf = [];
  let room = Math.max(1, context.room - 2 * padY);
  let repeats = repeatRows;
  let rowElement = -1;
  let rowIndex = -1;
  const rowTop = [0];
  const ends = Array.from({ length: rows }, () => []);
  const advanceRows = (to) => {
    while (rowIndex < to) {
      rowIndex += 1;
      rowStart.push(boxes.length);
      rowElement = layout ? parent : context.element(tableElement, "tableRow");
      members.push(rowElement);
    }
  };
  for (let index = 0; index < cells.length; index += 1) {
    const cell = cells[index];
    if (cell.row !== rowIndex) {
      if (cell.row >= repeatRows && repeatRows > 0 && rowIndex < repeatRows) {
        const repeatHeight = naturalRows(boxes, ends, rowTop, repeatRows, padY);
        if (repeatHeight <= context.room / 2) {
          room = Math.max(1, context.room - repeatHeight - 2 * padY);
        } else {
          repeats = 0;
        }
      }
      advanceRows(cell.row);
    }
    const header = cell.source !== null && cell.source.header;
    const element = layout ? parent : context.element(rowElement, header ? "headerCell" : "dataCell");
    members.push(element);
    elementOf.push(element);
    const cellWidth = offsets[cell.col + cell.colSpan] - offsets[cell.col];
    const padX = Math.min(style.paddingX, Math.max(0, (cellWidth - 1) / 2));
    let blocks = [];
    if (cell.source !== null) {
      const sources = cell.extra.length === 0 ? cell.source.blocks : [cell.source, ...cell.extra].flatMap((item) => item.blocks);
      blocks = yield* context.flowCell(
        sources,
        columnX(cell.col, cell.col + cell.colSpan) + padX,
        Math.max(1, cellWidth - 2 * padX),
        element,
        room
      );
    }
    ends[cell.row + cell.rowSpan - 1].push(boxes.length);
    boxes.push({
      row: cell.row,
      col: cell.col,
      rowSpan: cell.rowSpan,
      colSpan: cell.colSpan,
      x: columnX(cell.col, cell.col + cell.colSpan),
      width: cellWidth,
      element,
      header,
      filler: cell.source === null,
      background: cell.source === null ? null : cell.source.background,
      align: cell.source === null ? 0 : ALIGN[cell.source.verticalAlign] ?? 0,
      stack: stackOf(blocks)
    });
  }
  advanceRows(rows - 1);
  rowStart.push(boxes.length);
  naturalRows(boxes, ends, rowTop, rows, padY);
  const endCells = [];
  const endStart = [];
  for (let r = 0; r < rows; r += 1) {
    endStart.push(endCells.length);
    endCells.push(...ends[r]);
  }
  endStart.push(endCells.length);
  if (!layout) {
    setCellAttributes(context, boxes, elementOf, headerRows, rows, grid.width);
    context.setMembers(tableElement, members);
  }
  const captionHeight = caption === null ? 0 : caption.height + captionGap;
  let start = captionHeight + rowTop[headerRows];
  if (headerRows < rows) {
    let first = 0;
    for (let index = rowStart[headerRows]; index < rowStart[headerRows + 1]; index += 1) {
      first = Math.max(first, 2 * padY + boxes[index].stack.start);
    }
    start += first;
  }
  return {
    x: left,
    width: tableWidth,
    rtl,
    style,
    columns: grid.width,
    rows,
    cells: boxes,
    rowStart,
    endCells,
    endStart,
    rowTop,
    caption,
    captionGap,
    repeatRows: repeats,
    repeatHeight: rowTop[repeats],
    height: captionHeight + rowTop[rows],
    start
  };
}
function naturalRows(boxes, ends, rowTop, count, padY) {
  for (let r = rowTop.length - 1; r < count; r += 1) {
    let height = 0;
    for (const index of ends[r]) {
      const box = boxes[index];
      height = Math.max(height, 2 * padY + box.stack.height - (rowTop[r] - rowTop[box.row]));
    }
    rowTop.push(rowTop[r] + height);
  }
  return rowTop[count];
}
function setCellAttributes(context, boxes, elements, headerRows, rows, columns) {
  let named = false;
  const scopes = [];
  for (const box of boxes) {
    let scope = null;
    if (box.header) {
      scope = box.row < headerRows ? "Column" : "Row";
      named ||= scope === "Row";
    }
    scopes.push(scope);
    named ||= !box.filler && (box.rowSpan > 1 || box.colSpan > 1);
  }
  const columnHeaders = [];
  const rowHeaders = [];
  if (named) {
    for (let c = 0; c < columns; c += 1) {
      columnHeaders.push([]);
    }
    for (let r = 0; r < rows; r += 1) {
      rowHeaders.push([]);
    }
    for (let index = 0; index < boxes.length; index += 1) {
      const box = boxes[index];
      if (scopes[index] === "Column") {
        for (let c = box.col; c < box.col + box.colSpan; c += 1) {
          columnHeaders[c].push(elements[index]);
        }
      } else if (scopes[index] === "Row") {
        for (let r = box.row; r < box.row + box.rowSpan; r += 1) {
          rowHeaders[r].push({ id: elements[index], col: box.col });
        }
      }
    }
  }
  for (let index = 0; index < boxes.length; index += 1) {
    const box = boxes[index];
    let headers = null;
    if (named && !box.header && !box.filler) {
      const found = /* @__PURE__ */ new Set();
      for (let c = box.col; c < box.col + box.colSpan; c += 1) {
        for (const id of columnHeaders[c]) {
          found.add(id);
        }
      }
      for (let r = box.row; r < box.row + box.rowSpan; r += 1) {
        for (const item of rowHeaders[r]) {
          if (item.col < box.col) {
            found.add(item.id);
          }
        }
      }
      headers = found.size === 0 ? null : Array.from(found);
    }
    context.setCell(elements[index], {
      rowSpan: box.rowSpan,
      colSpan: box.colSpan,
      scope: scopes[index],
      headers
    });
  }
}
function createTableCursor() {
  return {
    started: false,
    caption: { item: 0, inner: null, started: false, top: 0 },
    row: 0,
    cells: /* @__PURE__ */ new Map(),
    next: false
  };
}
function remainingOf(stack, cursor) {
  const item = stack.items[cursor.item];
  if (item === void 0) {
    return 0;
  }
  if (cursor.inner !== null && item.kind === "table") {
    return stack.height - item.y - item.height + remainingTable(item.table, cursor.inner);
  }
  return stack.height - item.y + item.lead;
}
function remainingTable(table, cursor) {
  if (!cursor.started) {
    return table.height;
  }
  const { rowTop, style } = table;
  const after = rowTop[table.rows] - rowTop[Math.min(table.rows, cursor.row + 1)];
  let current = 0;
  for (const [index, cell] of cursor.cells) {
    const box = table.cells[index];
    const below = rowTop[box.row + box.rowSpan] - rowTop[Math.min(table.rows, cursor.row + 1)];
    current = Math.max(current, 2 * style.paddingY + remainingOf(box.stack, cell) - below);
  }
  return after + current;
}
function placeStack(stack, cursor, sink, top, limit, force, artifact) {
  const { items } = stack;
  let bottom = top;
  let previous = null;
  let placed = false;
  let tail = 0;
  while (cursor.item < items.length) {
    const item = items[cursor.item];
    let itemTop;
    if (previous === null) {
      itemTop = cursor.inner === null ? top + item.lead : top;
    } else {
      itemTop = bottom + item.y - previous;
    }
    if (item.kind === "line") {
      if (itemTop + item.height + item.lead > limit + EPSILON3 && !(force && !placed)) {
        break;
      }
      sink.line(item.block, item.index, itemTop, artifact);
      bottom = itemTop + item.height;
      tail = item.lead;
    } else {
      cursor.inner ??= createTableCursor();
      const result = placeTable(
        item.table,
        cursor.inner,
        sink,
        itemTop,
        limit,
        force && !placed,
        artifact,
        false
      );
      placed ||= cursor.inner.started;
      if (!result.done) {
        cursor.started ||= placed;
        return { bottom: Math.max(bottom, result.y), done: false };
      }
      cursor.inner = null;
      bottom = result.y;
      tail = 0;
    }
    previous = item.y + item.height;
    placed = true;
    cursor.item += 1;
  }
  cursor.started ||= placed;
  return { bottom: placed ? bottom + tail : bottom, done: cursor.item >= items.length };
}
function addBorders(sink, table, box, top, bottom, closed) {
  const { border, borderWidth } = table.style;
  if (border === null || borderWidth <= 0 || bottom - top < EPSILON3) {
    return;
  }
  const half = borderWidth / 2;
  const line = (x, y, width, height) => {
    sink.border({ x, y, width, height, fill: border, stroke: null });
  };
  const start = table.rtl ? box.x + box.width : box.x;
  const end = table.rtl ? box.x : box.x + box.width;
  line(box.x - half, top - half, box.width + borderWidth, borderWidth);
  line(start - half, top - half, borderWidth, bottom - top + borderWidth);
  if (box.col + box.colSpan === table.columns) {
    line(end - half, top - half, borderWidth, bottom - top + borderWidth);
  }
  if (closed) {
    line(box.x - half, bottom - half, box.width + borderWidth, borderWidth);
  }
}
function decorate(sink, slot, table, box, top, bottom, closed) {
  if (box.background !== null && bottom - top > EPSILON3) {
    sink.fill(slot, {
      x: box.x,
      y: top,
      width: box.width,
      height: bottom - top,
      fill: box.background,
      stroke: null
    });
  }
  addBorders(sink, table, box, top, bottom, closed);
}
function placeTable(table, cursor, sink, top, limit, fresh, artifact, pause, end = table.rows) {
  let y = top;
  let regionFresh = fresh;
  if (!cursor.started || cursor.caption.started) {
    const caption = table.caption;
    if (!cursor.started && !fresh && top + table.start > limit + EPSILON3) {
      return { y: top, done: false, paused: false };
    }
    cursor.started = true;
    if (caption !== null && cursor.caption.item < caption.items.length) {
      const result = placeStack(caption, cursor.caption, sink, y, limit, fresh, artifact);
      if (!result.done) {
        cursor.next = true;
        return { y: result.bottom, done: false, paused: false };
      }
      y = result.bottom + table.captionGap;
    }
  }
  const padY = table.style.paddingY;
  if (cursor.next) {
    cursor.next = false;
    if (cursor.row >= table.repeatRows && table.repeatRows > 0) {
      const repeat = createTableCursor();
      repeat.started = true;
      y = placeTable(table, repeat, sink, y, Infinity, false, true, false, table.repeatRows).y;
    }
    for (const cell of cursor.cells.values()) {
      cell.top = y;
    }
  }
  const regionTop = y;
  const first = cursor.row;
  while (cursor.row < end) {
    if (pause && cursor.row > first && sink.due()) {
      return { y, done: false, paused: true };
    }
    const r = cursor.row;
    for (let index = table.rowStart[r]; index < table.rowStart[r + 1]; index += 1) {
      if (!cursor.cells.has(index)) {
        cursor.cells.set(index, { item: 0, inner: null, started: false, top: y });
      }
    }
    let height = 0;
    let rest = 0;
    for (let k = table.endStart[r]; k < table.endStart[r + 1]; k += 1) {
      const index = table.endCells[k];
      const cell = cursor.cells.get(index);
      const box = table.cells[index];
      const remaining = remainingOf(box.stack, cell);
      height = Math.max(height, 2 * padY + remaining - (y - cell.top));
      rest = Math.max(rest, remaining);
    }
    if (y + height <= limit + EPSILON3 || regionFresh && rest === 0) {
      let bottom = y + height;
      const slots = [];
      let broken = false;
      for (let k = table.endStart[r]; k < table.endStart[r + 1]; k += 1) {
        const index = table.endCells[k];
        const cell = cursor.cells.get(index);
        const box = table.cells[index];
        slots.push(sink.reserve());
        const free = y + height - cell.top - 2 * padY - remainingOf(box.stack, cell);
        const offset = cell.started ? 0 : Math.max(0, free) * box.align;
        const result = placeStack(
          box.stack,
          cell,
          sink,
          cell.top + padY + offset,
          limit - padY,
          regionFresh && cell.top === regionTop,
          artifact
        );
        bottom = Math.max(bottom, result.bottom + padY);
        broken ||= !result.done;
      }
      if (!broken) {
        for (let k = table.endStart[r]; k < table.endStart[r + 1]; k += 1) {
          const index = table.endCells[k];
          const cell = cursor.cells.get(index);
          const box = table.cells[index];
          decorate(
            sink,
            slots[k - table.endStart[r]],
            table,
            box,
            cell.top,
            bottom,
            box.row + box.rowSpan === table.rows
          );
          cursor.cells.delete(index);
        }
        y = bottom;
        cursor.row += 1;
        regionFresh = false;
        continue;
      }
      return cutRow(table, cursor, sink, slots, limit, regionFresh, regionTop, artifact);
    }
    let breaks = regionFresh;
    if (!breaks) {
      breaks = true;
      for (let index = table.rowStart[r]; index < table.rowStart[r + 1]; index += 1) {
        const cell = cursor.cells.get(index);
        const stack = table.cells[index].stack;
        if (!cell.started && stack.items.length > 0 && y + 2 * padY + stack.start > limit + EPSILON3) {
          breaks = false;
          break;
        }
      }
    }
    if (breaks) {
      return cutRow(table, cursor, sink, [], limit, regionFresh, regionTop, artifact);
    }
    for (const [index, cell] of cursor.cells) {
      const box = table.cells[index];
      if (box.row === r && !cell.started) {
        cursor.cells.delete(index);
        continue;
      }
      const slot = sink.reserve();
      placeStack(box.stack, cell, sink, cell.top + padY, y - padY, false, artifact);
      decorate(sink, slot, table, box, cell.top, y, false);
    }
    const { border, borderWidth } = table.style;
    if (border !== null && borderWidth > 0 && y > regionTop + EPSILON3) {
      sink.border({
        x: table.x - borderWidth / 2,
        y: y - borderWidth / 2,
        width: table.width + borderWidth,
        height: borderWidth,
        fill: border,
        stroke: null
      });
    }
    cursor.next = true;
    return { y, done: false, paused: false };
  }
  return { y, done: true, paused: false };
}
function cutRow(table, cursor, sink, slots, limit, regionFresh, regionTop, artifact) {
  const r = cursor.row;
  const padY = table.style.paddingY;
  const places = /* @__PURE__ */ new Map();
  for (let k = 0; k < slots.length; k += 1) {
    places.set(table.endCells[table.endStart[r] + k], slots[k]);
  }
  let bottom = limit;
  for (const [index, cell] of cursor.cells) {
    if (places.has(index)) {
      continue;
    }
    places.set(index, sink.reserve());
    const result = placeStack(
      table.cells[index].stack,
      cell,
      sink,
      cell.top + padY,
      limit - padY,
      regionFresh && cell.top === regionTop,
      artifact
    );
    bottom = Math.max(bottom, result.bottom + padY);
  }
  for (const [index, cell] of cursor.cells) {
    decorate(sink, places.get(index), table, table.cells[index], cell.top, bottom, true);
  }
  cursor.next = true;
  return { y: bottom, done: false, paused: false };
}

// src/layout/layout.ts
var ORPHAN_LINES = 2;
var WIDOW_LINES = 2;
var LIST_INDENT = 24;
var MARKER_GAP = 6;
var MIN_TEXT_WIDTH = 72;
var DISC_SIZE = 0.36;
var SQUARE_SIZE = 0.32;
var BOX_SIZE = 0.72;
var RULE_HEIGHT = 1;
var NOTE_INDENT = 14;
var MISSING_IMAGE_PADDING = 6;
var MISSING_IMAGE_BORDER = "#999999";
var POINTS_PER_PIXEL = 0.75;
var BLACK2 = "#000000";
var WHITE_SPACE2 = /\s+/g;
var TEXT_STYLE = {
  family: null,
  size: null,
  bold: false,
  italic: false,
  underline: false,
  strike: false,
  color: null,
  highlight: null,
  code: false,
  verticalAlign: "baseline",
  lang: null
};
function checkSignal(signal) {
  if (signal !== void 0 && signal.aborted) {
    throw signal.reason;
  }
}
function bodyOf(page) {
  const { margin } = page;
  return {
    x: margin.left,
    y: margin.top,
    width: page.width - margin.left - margin.right,
    height: page.height - margin.top - margin.bottom
  };
}
function headerOf(page) {
  const { margin } = page;
  return {
    x: margin.left,
    y: 0,
    width: page.width - margin.left - margin.right,
    height: margin.top
  };
}
function footerOf(page) {
  const { margin } = page;
  return {
    x: margin.left,
    y: page.height - margin.bottom,
    width: page.width - margin.left - margin.right,
    height: margin.bottom
  };
}
function isTextBlock(block) {
  return block.kind === "paragraph" || block.kind === "heading" || block.kind === "unmapped" || block.kind === "code" || block.kind === "caption";
}
function destinationsOf(blocks) {
  const names = /* @__PURE__ */ new Map();
  const add = (name) => {
    if (!names.has(name)) {
      names.set(name, `d${names.size}`);
    }
  };
  const stack = [...blocks].reverse();
  while (stack.length > 0) {
    const block = stack.pop();
    if (isTextBlock(block)) {
      block.anchors.forEach(add);
      for (const inline of block.content) {
        if (inline.kind === "anchor") {
          add(inline.name);
        }
      }
    } else if (block.kind === "list") {
      for (let i = block.items.length - 1; i >= 0; i -= 1) {
        const children = block.items[i].blocks;
        for (let k = children.length - 1; k >= 0; k -= 1) {
          stack.push(children[k]);
        }
      }
    } else if (block.kind === "table") {
      for (let r = block.rows.length - 1; r >= 0; r -= 1) {
        const cells = block.rows[r].cells;
        for (let c = cells.length - 1; c >= 0; c -= 1) {
          for (let k = cells[c].blocks.length - 1; k >= 0; k -= 1) {
            stack.push(cells[c].blocks[k]);
          }
        }
      }
      if (block.caption !== null) {
        stack.push(block.caption);
      }
    } else if ("blocks" in block) {
      for (let k = block.blocks.length - 1; k >= 0; k -= 1) {
        stack.push(block.blocks[k]);
      }
    }
  }
  return names;
}
function createContext(fonts, measurer, elements) {
  const missingFonts = [];
  const seen = /* @__PURE__ */ new Set();
  return {
    measurer,
    chooser: new FontChooser(fonts, measurer, (family, bold, italic) => {
      const key = `${family.toLowerCase()} ${bold} ${italic}`;
      if (!seen.has(key)) {
        seen.add(key);
        missingFonts.push({ family, bold, italic });
      }
    }),
    codeFamily: fonts.codeFamily,
    elements,
    missing: /* @__PURE__ */ new Set(),
    missingList: [],
    noteTargets: [],
    missingFonts
  };
}
function insetFrom(x, width, start, end, rtl) {
  return rtl ? inset(x, width, end, start) : inset(x, width, start, end);
}
function inset(x, width, left, right = 0) {
  const room = width - left - right;
  if (room >= MIN_TEXT_WIDTH) {
    return [x + left, room];
  }
  if (width <= MIN_TEXT_WIDTH) {
    return [x, width];
  }
  const take = width - MIN_TEXT_WIDTH;
  const share = left + right === 0 ? 0 : take * (left / (left + right));
  return [x + share, MIN_TEXT_WIDTH];
}
var TOC_INDENT = 14;
var TOC_SPACE = 3;
var TOC_GAP = 8;
var TOC_DOT_COLOR = "#777777";
function elementRole(block) {
  switch (block.kind) {
    case "heading":
      return "heading";
    case "code":
      return "codeBlock";
    case "caption":
      return "caption";
    default:
      return "paragraph";
  }
}
function takeLabels(state, line) {
  if (state.pending.length === 0) {
    return;
  }
  for (const label of state.pending) {
    const { marker, size } = label;
    let width = label.width;
    if (marker.kind === "disc" || marker.kind === "circle") {
      width = DISC_SIZE * size;
    } else if (marker.kind === "square") {
      width = SQUARE_SIZE * size;
    } else if (marker.kind === "box") {
      width = BOX_SIZE * size;
    }
    const x = label.rtl ? Math.min(label.listX - width, label.textX + MARKER_GAP) : Math.max(label.listX, label.textX - MARKER_GAP - width);
    const placed = {
      element: label.element,
      marker,
      x,
      baseline: line.image === null ? line.baseline : Math.min(line.height, size * 0.8),
      size,
      color: BLACK2,
      runs: label.runs.map((run2) => ({ ...run2, x: x + run2.x }))
    };
    line.labels.push(placed);
  }
  state.pending = [];
}
function emptyLine(height, baseline) {
  return {
    height,
    baseline,
    runs: [],
    backgrounds: [],
    lines: [],
    links: [],
    anchors: [],
    labels: [],
    image: null,
    notes: []
  };
}
function addFlow(state, x, lines, style, frames, values = {}) {
  if (lines.length > 0) {
    takeLabels(state, lines[0]);
  }
  const block = {
    pageBreak: false,
    x,
    lines,
    spaceBefore: style.spaceBefore,
    spaceAfter: style.spaceAfter,
    keepWithNext: style.keepWithNext,
    unbreakable: values.unbreakable ?? false,
    frames,
    opens: [],
    closes: [],
    anchors: values.anchors ?? [],
    heading: values.heading ?? null,
    table: values.table ?? null
  };
  state.flow.push(block);
  return block;
}
function flowText(state, block, x, width, parent, frames, unbreakable = false) {
  const { context } = state;
  const [left, room] = insetFrom(x, width, block.style.indent, 0, block.style.direction === "rtl");
  const element = addBlockElement(context, parent, elementRole(block), {
    level: block.kind === "heading" ? block.level : 0,
    lang: block.lang
  });
  let firstIndent = 0;
  for (const label of state.pending) {
    const overflow = label.width + MARKER_GAP - Math.abs(label.textX - label.listX);
    firstIndent = Math.max(firstIndent, overflow);
  }
  const result = layoutText(
    { element, style: block.style, content: block.content, destinations: state.destinations },
    room,
    context,
    Math.min(firstIndent, room / 2)
  );
  if (result.notes.length > 0) {
    let owner = parent;
    if (owner !== -1 && context.elements[owner].role === "table") {
      owner = context.elements[owner].parent;
    }
    const notes = [];
    for (const note of result.notes) {
      const id = state.noteElements[note];
      if (id !== void 0) {
        context.elements[id] = { ...context.elements[id], parent: owner };
        notes.push(id);
      }
    }
    context.elements[element] = { ...context.elements[element], notes };
  }
  let heading = null;
  const anchors = [...block.anchors, ...result.anchors];
  if (block.kind === "heading") {
    const title = plainText(block.content);
    heading = title === "" ? null : { level: block.level, title };
    if (heading !== null && state.toc !== null) {
      const index = state.toc.headings.length;
      const anchor = `\0toc${index}`;
      state.destinations.set(anchor, `t${index}`);
      state.toc.headings.push({ level: block.level, title, lang: block.lang, anchor });
      anchors.push(anchor);
    }
  }
  addFlow(state, left, result.lines, block.style, frames, {
    anchors,
    heading,
    unbreakable
  });
}
function imageSize(block, file, width, height) {
  const fileWidth = file.width * POINTS_PER_PIXEL;
  const fileHeight = file.height * POINTS_PER_PIXEL;
  const ratio = fileWidth > 0 && fileHeight > 0 ? fileHeight / fileWidth : 1;
  let w = null;
  if (block.width !== null) {
    w = block.width.unit === "%" ? width * block.width.value / 100 : block.width.value;
  }
  let h = block.height;
  if (w !== null && h !== null) {
    const scale2 = Math.min(w / fileWidth, h / fileHeight);
    w = fileWidth * scale2;
    h = fileHeight * scale2;
  } else if (w !== null) {
    h = w * ratio;
  } else if (h !== null) {
    w = h / ratio;
  } else {
    w = fileWidth;
    h = fileHeight;
  }
  const scale = Math.min(1, width / w, height / h);
  return { width: Math.max(0.1, w * scale), height: Math.max(0.1, h * scale) };
}
function flowImage(state, block, x, width, parent, frames, keepWithNext) {
  const { context, tree } = state;
  const file = tree.images[block.image];
  const element = block.alt === "" ? -1 : addBlockElement(context, parent, "figure", { alt: block.alt });
  const space = {
    spaceBefore: block.style.spaceBefore,
    spaceAfter: block.style.spaceAfter,
    keepWithNext
  };
  if (file === void 0 || file.data === null) {
    const frameWidth = block.width === null ? width : Math.min(width, imageSize(block, { width: 1, height: 1 }, width, state.room).width);
    const frameX = x + alignOffset(block.align, width, frameWidth);
    const frame = {
      x: frameX,
      width: frameWidth,
      padding: MISSING_IMAGE_PADDING,
      style: {
        spaceBefore: 0,
        spaceAfter: 0,
        indent: 0,
        padding: MISSING_IMAGE_PADDING,
        inset: 0,
        bar: null,
        barWidth: 0,
        fill: null,
        border: MISSING_IMAGE_BORDER
      }
    };
    const [left, room] = inset(frameX, frameWidth, MISSING_IMAGE_PADDING, MISSING_IMAGE_PADDING);
    const result = layoutText(
      {
        element: element === -1 ? parent : element,
        style: block.style,
        content: block.alt === null || block.alt === "" ? [] : [{ kind: "text", text: block.alt, style: TEXT_STYLE }],
        destinations: state.destinations
      },
      room,
      context
    );
    const flow = addFlow(state, left, result.lines, space, [...frames, frame], {
      unbreakable: true
    });
    flow.opens.push(frame);
    flow.closes.push(frame);
    return;
  }
  const size = imageSize(block, file, width, Math.max(1, state.room - 2 * sumPadding(frames)));
  const offset = alignOffset(block.align, width, size.width);
  const line = emptyLine(size.height, size.height);
  const withImage = {
    ...line,
    image: { image: block.image, element, x: offset, y: 0, width: size.width, height: size.height }
  };
  addFlow(state, x, [withImage], space, frames);
}
function alignOffset(align, width, inner) {
  if (align === "center") {
    return Math.max(0, (width - inner) / 2);
  }
  return align === "right" ? Math.max(0, width - inner) : 0;
}
function markerRuns(state, text, size, element, rtl) {
  const { measurer, chooser, missing, missingList } = state.context;
  const face = chooser.face(null, false, false);
  const drawn = visualText(text, rtl);
  const actualText = drawn === text ? null : text;
  const runs = [];
  let x = 0;
  const push = (from2, to, font2, lost2) => {
    const part = drawn.slice(from2, to);
    const width = lost2 ? measurer.missingWidth(part, size) : measurer.width(font2, part, size);
    runs.push({
      x,
      text: part,
      font: font2,
      size,
      color: BLACK2,
      element,
      baseline: 0,
      width,
      missing: lost2,
      rtl: false,
      actualText
    });
    x += width;
  };
  let from = 0;
  let font = -1;
  let lost = false;
  for (let i = 0; i < drawn.length; ) {
    const code = drawn.codePointAt(i);
    const length = code > 65535 ? 2 : 1;
    if (code !== 32) {
      const found = chooser.faceFor(face, code, false, false);
      const charLost = found === -1;
      const charFont = charLost ? face : found;
      if (charLost) {
        const char = drawn.slice(i, i + length);
        if (!missing.has(char)) {
          missing.add(char);
          missingList.push(char);
        }
      }
      if (font === -1) {
        font = charFont;
        lost = charLost;
      } else if (charFont !== font || charLost !== lost) {
        push(from, i, font, lost);
        from = i;
        font = charFont;
        lost = charLost;
      }
    }
    i += length;
  }
  push(from, drawn.length, font === -1 ? face : font, lost);
  return { runs, width: x };
}
function* flowList(state, list, x, width, parent, frames) {
  const { context } = state;
  const element = addBlockElement(context, parent, "list", { numbering: list.numbering });
  const rtl = list.style.direction === "rtl";
  const [textX, textWidth] = insetFrom(x, width, LIST_INDENT, 0, rtl);
  const size = list.style.size;
  const first = state.flow.length;
  for (const item of list.items) {
    const itemElement = addBlockElement(context, element, "listItem");
    const { marker } = item;
    let alt = null;
    let actualText = null;
    if (marker.kind === "box") {
      alt = marker.alt;
    } else if (marker.kind === "disc") {
      actualText = "\u2022";
    } else if (marker.kind === "circle") {
      actualText = "\u25E6";
    } else if (marker.kind === "square") {
      actualText = "\u25AA";
    }
    const label = addBlockElement(context, itemElement, "label", { alt, actualText });
    const bodyElement = addBlockElement(context, itemElement, "listBody");
    const text = marker.kind === "text" ? markerRuns(state, marker.text, size, label, rtl) : null;
    if (marker.kind === "text" && text !== null && text.runs.some((run2) => run2.actualText !== null || run2.missing)) {
      context.elements[label] = { ...context.elements[label], actualText: marker.text };
    }
    const pending = {
      marker,
      element: label,
      textX: rtl ? textX + textWidth : textX,
      listX: rtl ? x + width : x,
      rtl,
      size,
      width: text === null ? 0 : text.width,
      runs: text === null ? [] : text.runs
    };
    state.pending.push(pending);
    yield* flowBlocks(state, item.blocks, textX, textWidth, bodyElement, frames);
    if (state.pending.includes(pending)) {
      const style = list.style;
      const height = style.size * style.lineHeight;
      addFlow(
        state,
        textX,
        [emptyLine(height, (height + style.size * 0.6) / 2)],
        { ...style, spaceBefore: 0 },
        frames
      );
    }
  }
  if (state.flow.length > first) {
    const head = state.flow[first];
    const tail = state.flow[state.flow.length - 1];
    head.spaceBefore = Math.max(head.spaceBefore, list.style.spaceBefore);
    tail.spaceAfter = Math.max(tail.spaceAfter, list.style.spaceAfter);
  }
}
function* flowContainer(state, blocks, style, role, name, x, width, parent, frames, rtl = false) {
  const [boxX, boxWidth] = insetFrom(x, width, style.indent, 0, rtl);
  const decorated = style.fill !== null || style.border !== null || style.bar !== null;
  const frame = { x: boxX, width: boxWidth, padding: style.padding, style, rtl };
  const [innerX, innerWidth] = insetFrom(
    boxX,
    boxWidth,
    style.inset + style.padding,
    style.padding,
    rtl
  );
  const element = role === null ? parent : addBlockElement(state.context, parent, role, { title: name });
  const first = state.flow.length;
  yield* flowBlocks(
    state,
    blocks,
    innerX,
    innerWidth,
    element,
    decorated ? [...frames, frame] : frames
  );
  if (state.flow.length === first) {
    return;
  }
  const head = state.flow[first];
  const tail = state.flow[state.flow.length - 1];
  if (decorated) {
    head.opens.push(frame);
    tail.closes.push(frame);
    if (style.padding > 0) {
      head.spaceBefore = style.spaceBefore;
      tail.spaceAfter = style.spaceAfter;
      return;
    }
  }
  head.spaceBefore = Math.max(head.spaceBefore, style.spaceBefore);
  tail.spaceAfter = Math.max(tail.spaceAfter, style.spaceAfter);
}
function* flowInto(state, blocks, x, width, parent, room) {
  const outer = state.flow;
  const outerRoom = state.room;
  const result = [];
  state.flow = result;
  state.room = room;
  yield* flowBlocks(state, blocks, x, width, parent, []);
  state.flow = outer;
  state.room = outerRoom;
  return result;
}
function* flowTableBlock(state, table, x, width, parent, frames) {
  const { context } = state;
  const tableContext = {
    element: (owner, role) => addBlockElement(context, owner, role),
    setCell: (id, cell) => {
      context.elements[id] = { ...context.elements[id], cell };
    },
    setMembers: (id, members) => {
      context.elements[id] = { ...context.elements[id], members };
    },
    flowCell: (blocks, cellX, cellWidth, owner, room) => flowInto(state, blocks, cellX, cellWidth, owner, room),
    flowCaption: (caption, captionX, captionWidth, owner) => {
      const outer = state.flow;
      const blocks = [];
      state.flow = blocks;
      const element = context.elements.length;
      flowText(state, caption, captionX, captionWidth, owner, []);
      state.flow = outer;
      return { blocks, element };
    },
    room: state.room
  };
  const box = yield* flowTable(tableContext, table, x, width, parent);
  if (box === null) {
    if (table.caption !== null) {
      flowText(state, table.caption, x, width, parent, frames);
    }
    return;
  }
  addFlow(state, x, [], { ...table.style, keepWithNext: false }, frames, { table: box });
}
function* flowBlocks(state, blocks, x, width, parent, frames) {
  for (let index = 0; index < blocks.length; index += 1) {
    const block = blocks[index];
    checkSignal(state.signal);
    if (state.due()) {
      yield;
    }
    switch (block.kind) {
      case "list":
        yield* flowList(state, block, x, width, parent, frames);
        break;
      case "quote":
        yield* flowContainer(
          state,
          block.blocks,
          block.style,
          "quote",
          null,
          x,
          width,
          parent,
          frames,
          block.direction === "rtl"
        );
        break;
      case "box":
        yield* flowContainer(
          state,
          block.blocks,
          block.style,
          "box",
          block.name,
          x,
          width,
          parent,
          frames,
          block.direction === "rtl"
        );
        break;
      case "group":
        yield* flowContainer(
          state,
          block.blocks,
          block.style,
          null,
          null,
          x,
          width,
          parent,
          frames,
          block.direction === "rtl"
        );
        break;
      case "figure": {
        const element = addBlockElement(state.context, parent, "figureGroup");
        const children = block.blocks;
        for (let k = 0; k < children.length; k += 1) {
          const child = children[k];
          if (child.kind === "image") {
            flowImage(state, child, x, width, element, frames, children[k + 1]?.kind === "caption");
          } else if (child.kind === "caption") {
            flowText(state, child, x, width, element, frames, true);
          } else {
            yield* flowBlocks(state, [child], x, width, element, frames);
          }
        }
        break;
      }
      case "image":
        flowImage(state, block, x, width, parent, frames, false);
        break;
      case "rule": {
        const line = emptyLine(RULE_HEIGHT, RULE_HEIGHT);
        const rule = {
          ...line,
          lines: [{ kind: "rule", x: 0, y: 0, width, height: RULE_HEIGHT, color: block.color }]
        };
        addFlow(state, x, [rule], block.style, frames);
        break;
      }
      case "table":
        yield* flowTableBlock(state, block, x, width, parent, frames);
        break;
      case "pageBreak":
        state.flow.push({
          pageBreak: true,
          x,
          lines: [],
          spaceBefore: 0,
          spaceAfter: 0,
          keepWithNext: false,
          unbreakable: false,
          frames,
          opens: [],
          closes: [],
          anchors: [],
          heading: null,
          table: null
        });
        break;
      case "code": {
        const box = block.box;
        const [boxX, boxWidth] = insetFrom(
          x,
          width,
          block.style.indent,
          0,
          block.style.direction === "rtl"
        );
        const frame = { x: boxX, width: boxWidth, padding: box.padding, style: box };
        const [innerX, innerWidth] = inset(boxX, boxWidth, box.padding, box.padding);
        const first = state.flow.length;
        flowText(
          state,
          { ...block, style: { ...block.style, indent: 0 } },
          innerX,
          innerWidth,
          parent,
          [...frames, frame]
        );
        const flow = state.flow[first];
        flow.opens.push(frame);
        flow.closes.push(frame);
        flow.spaceBefore = box.spaceBefore;
        flow.spaceAfter = box.spaceAfter;
        break;
      }
      case "toc": {
        const placeholder = addFlow(state, x, [], block.style, frames);
        state.toc?.slots.push({
          block,
          placeholder,
          element: addBlockElement(state.context, parent, "toc"),
          x,
          width,
          from: state.toc.headings.length
        });
        break;
      }
      default:
        flowText(state, block, x, width, parent, frames);
    }
  }
}
function singleLine(context, element, style, text, run2) {
  return layoutText(
    {
      element,
      style: { ...style, indent: 0, align: "left" },
      content: [{ kind: "text", text, style: run2 }],
      destinations: /* @__PURE__ */ new Map()
    },
    Infinity,
    context
  ).lines[0];
}
function lineWidth(line) {
  let width = 0;
  for (const run2 of line.runs) {
    width = Math.max(width, run2.x + run2.width);
  }
  return width;
}
function fillToc(state) {
  const { toc, context } = state;
  if (toc === null) {
    return;
  }
  for (let slotIndex = toc.slots.length - 1; slotIndex >= 0; slotIndex -= 1) {
    const slot = toc.slots[slotIndex];
    const { style } = slot.block;
    const entries = toc.headings.slice(slot.from).filter((heading) => heading.level <= slot.block.maxLevel);
    let top = 6;
    let deepest = 1;
    for (const entry of entries) {
      top = Math.min(top, entry.level);
      deepest = Math.max(deepest, entry.level);
    }
    const rtl = style.direction === "rtl";
    const reserve = lineWidth(singleLine(context, -1, style, "000", TEXT_STYLE)) + TOC_GAP;
    const start = state.flow.length;
    entries.forEach((entry, index) => {
      const item = addBlockElement(context, slot.element, "tocItem");
      const reference = addBlockElement(context, item, "reference", { lang: entry.lang });
      const indent = style.indent + (entry.level - top) * TOC_INDENT;
      const [left, room] = insetFrom(slot.x, slot.width, indent, reserve, rtl);
      const bold = entry.level === top && deepest > top;
      const result = layoutText(
        {
          element: reference,
          style: { ...style, indent: 0, align: rtl ? "right" : "left" },
          content: [
            {
              kind: "link",
              url: null,
              anchor: entry.anchor,
              title: null,
              content: [{ kind: "text", text: entry.title, style: { ...TEXT_STYLE, bold } }]
            }
          ],
          destinations: state.destinations
        },
        room,
        context
      );
      const last = index === entries.length - 1;
      const block = addFlow(
        state,
        left,
        result.lines,
        {
          spaceBefore: index === 0 ? style.spaceBefore : 0,
          spaceAfter: last ? style.spaceAfter : TOC_SPACE,
          keepWithNext: false
        },
        slot.placeholder.frames
      );
      block.toc = {
        destination: state.destinations.get(entry.anchor),
        style,
        bold,
        edge: rtl ? slot.x : slot.x + slot.width,
        reserve,
        rtl
      };
    });
    const made = state.flow.splice(start);
    state.flow.splice(state.flow.indexOf(slot.placeholder), 1, ...made);
  }
}
function fillPageNumbers(pages, marks, context) {
  if (marks.length === 0) {
    return;
  }
  const pageOf = /* @__PURE__ */ new Map();
  pages.forEach((page, index) => {
    for (const destination of page.destinations) {
      pageOf.set(destination.name, index);
    }
  });
  const lists = /* @__PURE__ */ new Map();
  for (const { page, line: lineIndex, mark } of marks) {
    const target = pageOf.get(mark.destination);
    if (target === void 0) {
      continue;
    }
    let lines = lists.get(page);
    if (lines === void 0) {
      lines = [...pages[page].lines];
      lists.set(page, lines);
    }
    const line = lines[lineIndex];
    const link = line.links[0];
    const element = link?.element ?? line.runs[0]?.element ?? -1;
    const run2 = { ...TEXT_STYLE, bold: mark.bold };
    const number = singleLine(context, element, mark.style, String(target + 1), run2);
    const width = lineWidth(number);
    const x = mark.rtl ? mark.edge : mark.edge - width;
    const shift = line.baseline - number.baseline;
    lines[lineIndex] = {
      ...line,
      runs: [
        ...line.runs,
        ...number.runs.map((item, index) => ({
          ...item,
          element,
          x: item.x + x,
          baseline: item.baseline + shift,
          // A reader of the text gets a space between the entry and its number.
          actualText: index === 0 ? ` ${item.actualText ?? item.text}` : item.actualText
        }))
      ],
      links: link === void 0 ? line.links : [...line.links, { element: link.element, x, y: link.y, width, height: link.height }]
    };
    let from = mark.rtl ? mark.edge + mark.reserve : -Infinity;
    let to = mark.rtl ? Infinity : mark.edge - mark.reserve;
    for (const item of line.runs) {
      if (mark.rtl) {
        to = Math.min(to, item.x - TOC_GAP / 2);
      } else {
        from = Math.max(from, item.x + item.width + TOC_GAP / 2);
      }
    }
    const dot = { ...TEXT_STYLE, color: TOC_DOT_COLOR };
    const one = lineWidth(singleLine(context, -1, mark.style, ".", dot));
    const step = lineWidth(singleLine(context, -1, mark.style, ". .", dot)) - one;
    const count = step > 0 ? Math.floor((to - from - one) / step) + 1 : 0;
    if (Number.isFinite(to - from) && count >= 3) {
      const dots = singleLine(context, -1, mark.style, `${". ".repeat(count - 1)}.`, dot);
      const dotsX = mark.rtl ? from : to - lineWidth(dots);
      lines.push({
        y: line.y,
        height: line.height,
        baseline: line.baseline,
        runs: dots.runs.map((item) => ({
          ...item,
          x: item.x + dotsX,
          baseline: item.baseline + line.baseline - dots.baseline
        })),
        backgrounds: [],
        lines: [],
        links: [],
        labels: [],
        image: null,
        artifact: true
      });
    }
  }
  for (const [page, lines] of lists) {
    pages[page] = { ...pages[page], lines };
  }
}
function* layoutSteps(tree, measurer, options, due) {
  const signal = options?.signal;
  const elements = [];
  const context = createContext(tree.fonts, measurer, elements);
  const body = bodyOf(tree.page);
  const footer = footerOf(tree.page);
  const destinations = destinationsOf(tree.blocks);
  const state = {
    tree,
    context,
    destinations,
    toc: tree.blocks.some((block) => block.kind === "toc") ? { headings: [], slots: [] } : null,
    body,
    flow: [],
    room: body.height,
    due,
    signal,
    pending: [],
    noteElements: []
  };
  const notes = yield* flowNotes(state);
  yield* flowBlocks(state, tree.blocks, body.x, body.width, -1, []);
  fillToc(state);
  const tocMarks = [];
  const pages = yield* paginate(state.flow, body, footer, destinations, due, signal, {
    notes,
    rtl: tree.direction === "rtl",
    onPage: options?.onPage,
    tocMarks
  });
  fillPageNumbers(pages, tocMarks, context);
  return {
    width: tree.page.width,
    height: tree.page.height,
    pages,
    elements,
    missing: context.missingList,
    missingFonts: context.missingFonts
  };
}
function* flowNotes(state) {
  const { tree, context, body } = state;
  const notes = [];
  const rtl = tree.direction === "rtl";
  const [textX, textWidth] = insetFrom(body.x, body.width, NOTE_INDENT, 0, rtl);
  for (let index = 0; index < tree.notes.length; index += 1) {
    const note = tree.notes[index];
    const element = addBlockElement(context, -1, "note");
    state.noteElements.push(element);
    const label = addBlockElement(context, element, "label");
    const size = note.size;
    const text = markerRuns(state, note.label, size, label, rtl);
    const pending = {
      marker: { kind: "text", text: note.label },
      element: label,
      textX: rtl ? textX + textWidth : textX,
      listX: rtl ? body.x + body.width : body.x,
      rtl,
      size,
      width: text.width,
      runs: text.runs
    };
    state.pending.push(pending);
    const blocks = yield* flowInto(state, note.blocks, textX, textWidth, element, body.height / 2);
    if (state.pending.includes(pending)) {
      const height = size * 1.2;
      const outer = state.flow;
      state.flow = blocks;
      addFlow(
        state,
        textX,
        [emptyLine(height, (height + size * 0.6) / 2)],
        { spaceBefore: 0, spaceAfter: 0, keepWithNext: false },
        []
      );
      state.flow = outer;
    }
    state.pending = [];
    notes.push({ stack: stackOf(blocks), destination: `n${index}` });
  }
  context.noteTargets = notes.map((note) => note.destination);
  return notes;
}
function* paginate(blocks, body, footer, destinations, due, signal, options) {
  const fullHeight = (block) => sumPadding(block.opens) + (block.table === null ? heightOf(block.lines, block.lines.length) : block.table.height) + sumPadding(block.closes);
  const keepHeights = new Array(blocks.length).fill(0);
  for (let i = blocks.length - 1; i >= 0; i -= 1) {
    const block = blocks[i];
    let height = fullHeight(block);
    const next = blocks[i + 1];
    if (block.keepWithNext && next !== void 0 && !next.pageBreak) {
      height += Math.max(block.spaceAfter, next.spaceBefore);
      if (next.keepWithNext) {
        height += keepHeights[i + 1];
      } else if (next.unbreakable) {
        height += fullHeight(next);
      } else if (next.table !== null) {
        height += sumPadding(next.opens) + next.table.start;
      } else {
        height += sumPadding(next.opens) + heightOf(next.lines, Math.min(ORPHAN_LINES, next.lines.length));
      }
    }
    keepHeights[i] = height;
  }
  const sink = new PageSink(body, footer, destinations);
  sink.due = due;
  sink.rtl = options.rtl;
  if (options.onPage !== void 0) {
    sink.onPage = options.onPage;
  }
  if (options.tocMarks !== void 0) {
    sink.tocMarks = options.tocMarks;
  }
  sink.setNotes(options.notes);
  sink.placeNote = (stack, from, to, top) => {
    const part = { ...stack, items: stack.items.slice(from, to) };
    placeStack(
      part,
      { item: 0, inner: null, started: false, top },
      sink,
      top,
      Infinity,
      true,
      false
    );
  };
  let y = body.y;
  let atTop = true;
  const newPage = () => {
    sink.close();
    y = body.y;
    atTop = true;
  };
  let spaceAfter = 0;
  for (let index = 0; index < blocks.length; index += 1) {
    checkSignal(signal);
    if (due()) {
      yield;
    }
    const block = blocks[index];
    if (block.pageBreak) {
      if (!atTop) {
        newPage();
      }
      spaceAfter = 0;
      continue;
    }
    const { lines } = block;
    const gap = atTop ? 0 : Math.max(spaceAfter, block.spaceBefore);
    const keep = keepHeights[index];
    if (!atTop && block.keepWithNext && y + gap + keep > sink.bottom && keep <= body.height) {
      newPage();
    }
    if (!atTop) {
      y += Math.max(spaceAfter, block.spaceBefore);
    }
    const padTop = sumPadding(block.opens);
    if (block.table !== null) {
      const cursor = createTableCursor();
      let first = true;
      y += padTop;
      for (; ; ) {
        const top = y;
        const created = sink.extend(block, first, false, top, top);
        sink.deferNotes = true;
        const result = placeTable(block.table, cursor, sink, top, sink.bottom, atTop, false, true);
        sink.deferNotes = false;
        if (cursor.started) {
          sink.flushNotes(result.y);
        }
        if (!cursor.started) {
          sink.forget(created);
          y -= padTop;
          newPage();
          y += padTop;
          continue;
        }
        sink.extend(block, first, result.done, top, result.y);
        first = false;
        y = result.y;
        atTop &&= y === top;
        if (result.done) {
          break;
        }
        if (result.paused) {
          yield;
          checkSignal(signal);
          continue;
        }
        newPage();
      }
      atTop = false;
      y += sumPadding(block.closes);
      spaceAfter = block.spaceAfter;
      continue;
    }
    let start = 0;
    while (start < lines.length) {
      const top = start === 0 ? y + padTop : y;
      let fit = 0;
      let height = 0;
      let notes = 0;
      const bottom = sink.bottom;
      while (start + fit < lines.length) {
        const line = lines[start + fit];
        const need = line.notes.length === 0 ? 0 : sink.noteNeed(line, notes > 0);
        if (top + height + line.height + notes + need > bottom) {
          break;
        }
        height += line.height;
        notes += need;
        fit += 1;
      }
      const remaining = lines.length - start;
      let count = fit;
      if (fit < remaining) {
        if (block.unbreakable) {
          count = 0;
        } else {
          if (remaining - count < WIDOW_LINES) {
            count = remaining - WIDOW_LINES;
          }
          if (start === 0 && count < ORPHAN_LINES) {
            count = 0;
          }
        }
        if (count <= 0) {
          if (!atTop) {
            newPage();
            continue;
          }
          count = Math.max(1, fit);
        }
      }
      if (start === 0) {
        y += padTop;
      }
      const end = start + count;
      for (let i = start; i < end; i += 1) {
        if (i > start && y + lines[i].height + sink.noteNeed(lines[i], false) > sink.bottom) {
          count = i - start;
          break;
        }
        sink.line(block, i, y);
        y += lines[i].height;
        atTop = false;
      }
      start += count;
      if (start < lines.length) {
        newPage();
      }
    }
    y += sumPadding(block.closes);
    spaceAfter = block.spaceAfter;
  }
  sink.finish();
  return sink.pages;
}
var FOOTER_SIZE = 9;
var FOOTER_COLOR = "#555555";
function headingsOfPages(pages) {
  const open = [];
  const add = (item) => {
    open.length = Math.min(open.length, item.level - 1);
    open[item.level - 1] = item.title;
  };
  return pages.map((page) => {
    const lower = [];
    for (const item of page.outline) {
      if (lower.length === 0 && item.y <= page.body.y + 1) {
        add(item);
      } else {
        lower.push(item);
      }
    }
    const result = [];
    for (let level = 0; level < open.length; level += 1) {
      const title = open[level];
      if (title !== void 0) {
        result.push(title);
      }
    }
    lower.forEach(add);
    return result;
  });
}
function layoutMargins(tree, measurer, pages) {
  const context = createContext(tree.fonts, measurer, []);
  const style = {
    size: FOOTER_SIZE,
    lineHeight: 1.2,
    spaceBefore: 0,
    spaceAfter: 0,
    keepWithNext: false,
    align: "left",
    indent: 0,
    direction: tree.direction
  };
  const rtl = tree.direction === "rtl";
  const place = (text, region, edge, list) => {
    const clean = typeof text === "string" ? text.replace(WHITE_SPACE2, " ").trim() : "";
    if (clean === "") {
      return;
    }
    const result = layoutText(
      {
        element: -1,
        style,
        content: [{ kind: "text", text: clean, style: { ...TEXT_STYLE, color: FOOTER_COLOR } }],
        destinations: /* @__PURE__ */ new Map()
      },
      Infinity,
      context
    );
    const line = result.lines[0];
    let width = 0;
    for (const item of line.runs) {
      width = Math.max(width, item.x + item.width);
    }
    const free = Math.max(0, region.width - width);
    const x = region.x + (edge === "left" ? 0 : edge === "center" ? free / 2 : free);
    const top = region.y + Math.max(0, (region.height - line.height) / 2);
    list.push(placeLine(line, x, top));
  };
  const linesOf = (texts, region) => {
    const list = [];
    if (texts !== null) {
      place(texts.start, region, rtl ? "right" : "left", list);
      place(texts.center, region, "center", list);
      place(texts.end, region, rtl ? "left" : "right", list);
    }
    return list;
  };
  const header = headerOf(tree.page);
  const footer = footerOf(tree.page);
  const lines = pages.map((page) => ({
    header: linesOf(page.header, header),
    footer: linesOf(page.footer, footer)
  }));
  return { lines, missing: context.missingList, missingFonts: context.missingFonts };
}

// src/options.ts
var MAX_PAGES = 1e5;
var PAGE_SIZES = {
  a4: { width: 595.28, height: 841.89 },
  letter: { width: 612, height: 792 }
};
var MIN_SIDE = 72;
var MAX_SIDE2 = 14400;
var DEFAULT_MARGIN = "1in";
var MARGIN = /^(?:0|(?:\d*\.)?\d+(?:mm|cm|in|pt|pc|px))(?: (?:0|(?:\d*\.)?\d+(?:mm|cm|in|pt|pc|px))){0,3}$/;
var LENGTH = /^((?:\d*\.)?\d+)(mm|cm|in|pt|pc|px)?$/;
var POINTS = /* @__PURE__ */ new Map([
  ["mm", 72 / 25.4],
  ["cm", 72 / 2.54],
  ["in", 72],
  ["pt", 1],
  ["pc", 12],
  ["px", 0.75]
]);
var MIN_BODY = 72;
var MAX_FONTS = 64;
var FAMILY_NAME = /^[\p{L}\p{N}_-]+(?: [\p{L}\p{N}_-]+)*$/u;
var CONTROL = /[\u0000-\u001F\u007F-\u009F]/g;
var MAX_TITLE2 = 1e3;
var LANGUAGE = /^[a-z]{1,8}(?:-[\da-z]{1,8})*$/i;
function isSignal(value) {
  return typeof value === "object" && value !== null && typeof value.aborted === "boolean" && typeof value.addEventListener === "function";
}
function marginsOf(value) {
  const points = value.split(" ").map((length) => {
    const match = LENGTH.exec(length);
    return Number(match[1]) * (match[2] === void 0 ? 0 : POINTS.get(match[2]));
  });
  const [top, right = top, bottom = top, left = right] = points;
  return { top, right, bottom, left };
}
function pageSizeOf(value) {
  if (value === void 0 || value === "a4") {
    return PAGE_SIZES.a4;
  }
  if (value === "letter") {
    return PAGE_SIZES.letter;
  }
  const size = value;
  const side = (length) => typeof length === "number" && length >= MIN_SIDE && length <= MAX_SIDE2;
  if (typeof size !== "object" || size === null || !side(size.width) || !side(size.height)) {
    throw new PDFSmithError(
      'The option `pageSize` is not "a4", "letter", or a width and a height from 72 to 14,400 points. The render cannot make a page of another size. Pass "a4", "letter", or an object such as `{ width: 420, height: 595 }`, or remove the option to use A4.',
      "invalid-option"
    );
  }
  return { width: size.width, height: size.height };
}
function fontFaces(fonts) {
  if (fonts === void 0) {
    return [];
  }
  if (!Array.isArray(fonts) || fonts.length > MAX_FONTS) {
    throw new PDFSmithError(
      "The option `fonts` is not a list of 64 fonts at most. The render reads each item as a font file with its family. Pass a list of objects with `family` and `data`, or remove the option to use the standard fonts.",
      "invalid-option"
    );
  }
  const faces = fonts.map((font) => {
    const family = typeof font?.family === "string" ? font.family.trim() : "";
    const data = font?.data;
    if (family.length === 0 || family.length > 100 || !FAMILY_NAME.test(family) || !(data instanceof Uint8Array || data instanceof ArrayBuffer) || font.weight !== void 0 && font.weight !== "normal" && font.weight !== "bold" || font.style !== void 0 && font.style !== "normal" && font.style !== "italic") {
      throw new PDFSmithError(
        'An item of the option `fonts` is not a font. Each item needs a family name of letters, digits, spaces, `_`, or `-`, and the bytes of the font file in `data`. The `weight` is "normal" or "bold", and the `style` is "normal" or "italic". Correct the item, or remove it.',
        "invalid-option"
      );
    }
    return {
      family,
      bold: font.weight === "bold",
      italic: font.style === "italic",
      standard: null,
      data: data instanceof Uint8Array ? data : new Uint8Array(data)
    };
  });
  const keys = /* @__PURE__ */ new Set();
  for (const face of faces) {
    const key = `${face.family.toLowerCase()} ${face.bold} ${face.italic}`;
    if (keys.has(key)) {
      throw new PDFSmithError(
        "Two items of the option `fonts` have the same family, weight, and style. The render cannot choose one of the two font files for the text. Remove one of the two items, or give it another family, weight, or style.",
        "invalid-option"
      );
    }
    keys.add(key);
  }
  return faces;
}
function checkFunction(value, name, use) {
  if (value !== void 0 && typeof value !== "function") {
    throw new PDFSmithError(
      `The option \`${name}\` is not a function. The render calls it ${use}. Pass a function, or remove the option.`,
      "invalid-option"
    );
  }
}
var OPTION_KEYS = [
  "pageSize",
  "margin",
  "fonts",
  "font",
  "codeFont",
  "conformance",
  "resolveImage",
  "onImageError",
  "header",
  "footer",
  "maxPages",
  "onReport",
  "signal"
];
function resolveOptions(options) {
  if (options !== void 0 && (typeof options !== "object" || options === null)) {
    throw new PDFSmithError(
      "The options of the render are not an object. The render reads each option from its keys. Pass an object, or no second argument.",
      "invalid-option"
    );
  }
  for (const key in options) {
    if (!OPTION_KEYS.includes(key)) {
      throw new PDFSmithError(
        `The render does not know the option \`${key}\`. An option with a wrong name would have no effect on the file. Use one of the names ${OPTION_KEYS.map((name) => `\`${name}\``).join(", ")}, or remove the option.`,
        "invalid-option"
      );
    }
  }
  const { width, height } = pageSizeOf(options?.pageSize);
  const marginValue = options?.margin ?? DEFAULT_MARGIN;
  const margin = typeof marginValue === "string" && marginValue.length <= 100 && MARGIN.test(marginValue) ? marginsOf(marginValue) : null;
  if (margin === null || width - margin.left - margin.right < MIN_BODY || height - margin.top - margin.bottom < MIN_BODY) {
    throw new PDFSmithError(
      'The option `margin` is not a list of CSS lengths that leaves 1 inch for the text. The render needs one to four lengths such as "20mm" or "1in 0.75in", and a text area of 1 inch at least in each direction. Pass such a value, or remove the option to use 1 inch.',
      "invalid-option"
    );
  }
  const header = options?.header;
  checkFunction(header, "header", "for each page to get the text of the header");
  const footer = options?.footer;
  checkFunction(footer, "footer", "for each page to get the text of the footer");
  const maxPages = options?.maxPages;
  if (maxPages !== void 0 && (typeof maxPages !== "number" || !Number.isInteger(maxPages) || maxPages < 1 || maxPages > MAX_PAGES)) {
    throw new PDFSmithError(
      "The option `maxPages` is not a whole number from 1 to 100,000. The render stops when the file needs more pages than this number. Pass such a number, or remove the option for no limit.",
      "invalid-option"
    );
  }
  const onReport = options?.onReport;
  checkFunction(onReport, "onReport", "for each case of content that it changed or dropped");
  const resolveImage = options?.resolveImage;
  checkFunction(resolveImage, "resolveImage", "to load the file of each image");
  const onImageError = options?.onImageError;
  checkFunction(onImageError, "onImageError", "for each image that it skips");
  const signal = options?.signal;
  if (signal !== void 0 && !isSignal(signal)) {
    throw new PDFSmithError(
      "The option `signal` is not an `AbortSignal`. The render reads the signal to stop. Pass the `signal` of an `AbortController`, or remove the option.",
      "invalid-option"
    );
  }
  const font = options?.font;
  if (font !== void 0 && (typeof font !== "string" || font.replace(CONTROL, "").trim() === "")) {
    throw new PDFSmithError(
      "The option `font` is not a font name. The render takes the font of the text by this name, so it must be a text that is not empty. Pass the family of an item of the option `fonts`, or remove the option to use the first family.",
      "invalid-option"
    );
  }
  const codeFont = options?.codeFont;
  if (codeFont !== void 0 && (typeof codeFont !== "string" || codeFont.replace(CONTROL, "").trim() === "")) {
    throw new PDFSmithError(
      "The option `codeFont` is not a font name. The render takes the font of code by this name, so it must be a text that is not empty. Pass the family of an item of the option `fonts`, or remove the option to use Courier.",
      "invalid-option"
    );
  }
  const conformance = options?.conformance;
  if (conformance !== void 0 && conformance !== "pdf-ua-1") {
    throw new PDFSmithError(
      'The option `conformance` is not the name of a standard that the render knows. The render writes the identifier of the standard into the file, so it must know the name. Pass "pdf-ua-1", or remove the option for a file without a claim.',
      "invalid-option"
    );
  }
  return {
    width,
    height,
    margin,
    conformance: conformance ?? null,
    fonts: fontFaces(options?.fonts),
    font: font === void 0 ? null : font.replace(CONTROL, "").trim().slice(0, 100),
    codeFont: codeFont === void 0 ? null : codeFont.replace(CONTROL, "").trim().slice(0, 100),
    resolveImage,
    onImageError,
    header,
    footer,
    maxPages: maxPages ?? Infinity,
    onReport,
    signal
  };
}
function checkRenderOptions(options) {
  resolveOptions(options);
}
var INPUT_KEYS = [
  "title",
  "author",
  "subject",
  "keywords",
  "lang",
  "direction",
  "blocks",
  "notes",
  "images",
  "style"
];
function propertyOf(value) {
  const text = typeof value === "string" ? value.replace(CONTROL, "").trim() : "";
  return text === "" ? null : wellFormedText(text.slice(0, MAX_TITLE2));
}
function languageOf(value) {
  return typeof value === "string" && value.length <= 35 && LANGUAGE.test(value) ? value : null;
}
function resolveInput(input, codeFamily = STANDARD_CODE_FAMILY) {
  if (typeof input !== "object" || input === null || !Array.isArray(input.blocks)) {
    throw new PDFSmithError(
      "The input of the render has no list `blocks`. The render reads the content of the file from the blocks of the layout tree. Pass an object such as `{ blocks: [] }`.",
      "invalid-input"
    );
  }
  const lang = input.lang ?? "en";
  if (languageOf(lang) === null) {
    throw new PDFSmithError(
      'The field `lang` of the input is not a language tag. The file gives the language to a screen reader, so it must be a tag such as "en" or "de-CH". Pass a language tag, or remove the field to use "en".',
      "invalid-input"
    );
  }
  const direction = input.direction ?? "ltr";
  if (direction !== "ltr" && direction !== "rtl") {
    throw new PDFSmithError(
      'The field `direction` of the input is not "ltr" or "rtl". The footer and the notes get this direction, so it must be one of the two directions. Pass "ltr" or "rtl", or remove the field to use "ltr".',
      "invalid-input"
    );
  }
  const images = input.images ?? [];
  if (!Array.isArray(images) || images.some((src) => typeof src !== "string")) {
    throw new PDFSmithError(
      "The field `images` of the input is not a list of addresses. The render reads the address of each image from this list. Pass a list of texts, or remove the field.",
      "invalid-input"
    );
  }
  for (const key in input) {
    if (!INPUT_KEYS.includes(key)) {
      throw new PDFSmithError(
        `The input has the field \`${key}\`, which the render does not know. A field with a wrong name would have no effect on the file. Use one of the names ${INPUT_KEYS.map((name) => `\`${name}\``).join(", ")}, or remove the field.`,
        "invalid-input"
      );
    }
  }
  for (const key of ["title", "author", "subject"]) {
    const value = input[key];
    if (value !== void 0 && value !== null && typeof value !== "string") {
      throw new PDFSmithError(
        `The field \`${key}\` of the input is not a text. A reader shows this property of the file, so the render cannot use another value. Pass a text, or remove the field.`,
        "invalid-input"
      );
    }
  }
  const keywords = input.keywords;
  if (keywords !== void 0 && keywords !== null && typeof keywords !== "string" && !(Array.isArray(keywords) && keywords.every((item) => typeof item === "string"))) {
    throw new PDFSmithError(
      "The field `keywords` of the input is not a text or a list of texts. The file has the keywords as one of its properties, so the render cannot use another value. Pass a text or a list of texts, or remove the field.",
      "invalid-input"
    );
  }
  const document = readDocument({
    direction,
    blocks: input.blocks,
    notes: input.notes,
    images,
    style: input.style,
    codeFamily
  });
  return {
    title: propertyOf(input.title),
    author: propertyOf(input.author),
    subject: propertyOf(input.subject),
    keywords: propertyOf(Array.isArray(keywords) ? keywords.join(", ") : keywords),
    lang,
    direction,
    blocks: document.blocks,
    notes: document.notes,
    images: document.images,
    withoutAlt: document.withoutAlt.map((index) => document.images[index]),
    skippedHeadings: document.skippedHeadings,
    missingAnchors: document.missingAnchors
  };
}
function checkRenderInput(input) {
  resolveInput(input);
}

// src/pack.ts
var OBJECTS_PER_STREAM = 200;
var encoder = new TextEncoder();
var decoder = new TextDecoder("latin1");
function canPack() {
  return typeof CompressionStream === "function";
}
async function deflate(data) {
  const source = new ReadableStream({
    start(controller) {
      controller.enqueue(data);
      controller.close();
    }
  });
  const reader = source.pipeThrough(new CompressionStream("deflate")).getReader();
  const chunks = [];
  let length = 0;
  for (let read = await reader.read(); !read.done; read = await reader.read()) {
    chunks.push(read.value);
    length += read.value.length;
  }
  return join(chunks, length);
}
function join(chunks, length) {
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}
function lastIndexOf(bytes, text, window) {
  const from = Math.max(0, bytes.length - window);
  const index = decoder.decode(bytes.subarray(from)).lastIndexOf(text);
  return index === -1 ? -1 : from + index;
}
function endsWith(bytes, end, text) {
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
function readFile(bytes) {
  const startxref = lastIndexOf(bytes, "startxref", 64);
  if (startxref === -1) {
    return null;
  }
  const table = Number(
    /^startxref\s+(\d+)\s+%%EOF\s*$/.exec(decoder.decode(bytes.subarray(startxref)))?.[1]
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
  const starts = [];
  for (let id = 0; id < size; id += 1) {
    const line = tail.slice(entries + id * 20, entries + id * 20 + 20);
    const entry = /^(\d{10}) (\d{5}) ([nf]) \n$/.exec(line);
    if (entry === null) {
      return null;
    }
    if (entry[3] === "n") {
      if (entry[2] !== "00000") {
        return null;
      }
      starts.push({ id, start: Number(entry[1]) });
    } else if (id !== 0) {
      return null;
    }
  }
  starts.sort((a, b) => a.start - b.start);
  const objects = starts.map(({ id, start }, index) => ({
    id,
    start,
    end: index + 1 < starts.length ? starts[index + 1].start : table
  }));
  for (const object of objects) {
    const header = `${object.id} 0 obj
`;
    if (object.end > table || decoder.decode(bytes.subarray(object.start, object.start + header.length)) !== header || !endsWith(bytes, object.end, "\nendobj\n")) {
      return null;
    }
  }
  return { objects, size, trailer: trailer[1].replace(/^\/Size \d+\n/, ""), root, info };
}
function writeNumber(target, at, value, width) {
  let rest = value;
  for (let i = width - 1; i >= 0; i -= 1) {
    target[at + i] = rest % 256;
    rest = Math.floor(rest / 256);
  }
}
async function packFile(bytes) {
  if (!canPack()) {
    return bytes;
  }
  const file = readFile(bytes);
  if (file === null) {
    return bytes;
  }
  const kept = [];
  const packed = [];
  for (const object of file.objects) {
    if (object.id === file.root || object.id === file.info || endsWith(bytes, object.end, "\nendstream\nendobj\n")) {
      kept.push(object);
    } else {
      packed.push(object);
    }
  }
  if (packed.length === 0) {
    return bytes;
  }
  packed.sort((a, b) => a.id - b.id);
  const groups = [];
  for (let i = 0; i < packed.length; i += OBJECTS_PER_STREAM) {
    groups.push(packed.slice(i, i + OBJECTS_PER_STREAM));
  }
  const streams = await Promise.all(
    groups.map(async (group) => {
      const pairs = [];
      const bodies = [];
      let offset = 0;
      for (const object of group) {
        const body = bytes.subarray(
          object.start + `${object.id} 0 obj
`.length,
          object.end - "endobj\n".length
        );
        pairs.push(`${object.id} ${offset}`);
        bodies.push(body);
        offset += body.length;
      }
      const header = encoder.encode(`${pairs.join(" ")}
`);
      const data2 = await deflate(join([header, ...bodies], header.length + offset));
      return { count: group.length, first: header.length, data: data2 };
    })
  );
  const chunks = [];
  let length = 0;
  const write = (chunk) => {
    chunks.push(chunk);
    length += chunk.length;
  };
  const size = file.size + streams.length + 1;
  const types = new Uint8Array(size);
  const first = new Float64Array(size);
  const second = new Uint16Array(size);
  second[0] = 65535;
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
        `${id} 0 obj
<<
/Type /ObjStm
/N ${stream.count}
/First ${stream.first}
/Filter /FlateDecode
/Length ${stream.data.length}
>>
stream
`
      )
    );
    write(stream.data);
    write(encoder.encode("\nendstream\nendobj\n"));
  });
  const table = size - 1;
  types[table] = 1;
  first[table] = length;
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
      `${table} 0 obj
<<
/Type /XRef
/Size ${size}
/W [1 ${width} 2]
${file.trailer}/Filter /FlateDecode
/Length ${data.length}
>>
stream
`
    )
  );
  write(data);
  write(encoder.encode(`
endstream
endobj
startxref
${first[table]}
%%EOF
`));
  return join(chunks, length);
}

// src/surface/surface.ts
import { PDFDocument, registerStdFonts } from "pdfkit";
import Courier from "pdfkit/standard-fonts/Courier";
import CourierBold from "pdfkit/standard-fonts/CourierBold";
import CourierBoldOblique from "pdfkit/standard-fonts/CourierBoldOblique";
import CourierOblique from "pdfkit/standard-fonts/CourierOblique";
import Helvetica from "pdfkit/standard-fonts/Helvetica";
import HelveticaBold from "pdfkit/standard-fonts/HelveticaBold";
import HelveticaBoldOblique from "pdfkit/standard-fonts/HelveticaBoldOblique";
import HelveticaOblique from "pdfkit/standard-fonts/HelveticaOblique";
import { create } from "fontkit";
var STANDARD_DATA = [
  Helvetica,
  HelveticaBold,
  HelveticaOblique,
  HelveticaBoldOblique,
  Courier,
  CourierBold,
  CourierOblique,
  CourierBoldOblique
];
var MISSING_WIDTH = 0.5;
function countCharacters(text) {
  let count = 0;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    const second = code >= 56320 && code <= 57343 && i > 0;
    const first = second ? text.charCodeAt(i - 1) : 0;
    if (!second || first < 55296 || first > 56319) {
      count += 1;
    }
  }
  return count;
}
var WIN_ANSI_EXTRA = /* @__PURE__ */ new Set([
  8364,
  8218,
  402,
  8222,
  8230,
  8224,
  8225,
  710,
  8240,
  352,
  8249,
  338,
  381,
  8216,
  8217,
  8220,
  8221,
  8226,
  8211,
  8212,
  732,
  8482,
  353,
  8250,
  339,
  382,
  376
]);
var NOT_ASCII = /[^ -~]/;
var FEATURES = {};
var MAX_SHAPED_TEXTS = 2e4;
function num(value) {
  return String(Math.round(value * 1e3) / 1e3);
}
function textMatrix(x, y) {
  return `1 0 0 -1 ${num(x)} ${num(y)} Tm`;
}
function hasStandardChar(codePoint) {
  return codePoint >= 32 && codePoint <= 126 || codePoint >= 160 && codePoint <= 255 || WIN_ANSI_EXTRA.has(codePoint);
}
function hasPlatformBytes() {
  return typeof TextEncoder !== "function" || new TextEncoder().encode("a") instanceof Uint8Array;
}
var registered = false;
function registerStandardFonts() {
  if (!registered) {
    registerStdFonts(...STANDARD_DATA);
    registered = true;
  }
}
function openFont(data) {
  try {
    const font = create(data);
    return typeof font.layout === "function" && typeof font.hasGlyphForCodePoint === "function" ? font : null;
  } catch {
    return null;
  }
}
function shapingFont(font, rtl) {
  const layout = (text, features) => font.layout(
    text,
    { ...features, vert: false, vrt2: false },
    void 0,
    void 0,
    rtl() ? "rtl" : "ltr"
  );
  return new Proxy(font, {
    get(target, key) {
      if (key === "layout") {
        return layout;
      }
      const value = Reflect.get(target, key, target);
      return typeof value === "function" ? value.bind(target) : value;
    }
  });
}
var TYPES = {
  paragraph: "P",
  heading: "H",
  link: "Link",
  code: "Code",
  span: "Span",
  list: "L",
  listItem: "LI",
  label: "Lbl",
  listBody: "LBody",
  quote: "BlockQuote",
  reference: "Reference",
  note: "Note",
  toc: "TOC",
  tocItem: "TOCI",
  box: "Div",
  codeBlock: "Code",
  figureGroup: "Div",
  figure: "Figure",
  caption: "Caption",
  table: "Table",
  tableRow: "TR",
  headerCell: "TH",
  dataCell: "TD"
};
function cellId(id) {
  return `c${id}`;
}
function noteId(id) {
  return `n${id}`;
}
function typeOf(element) {
  return element.role === "heading" ? `H${element.level}` : TYPES[element.role];
}
var MARKER_LINE = 0.07;
var PDFSurface = class {
  #doc;
  #faces;
  /** The names of the standard fonts with text in the file. */
  #standard = /* @__PURE__ */ new Set();
  /** The name of the standard font of each face, or an empty text for a face with a font file. */
  #standardNames = [];
  #chunks = [];
  #done;
  /** The stream of the browser build, or `null` for the stream of Node. */
  #own;
  /** The opened file of each image of the tree, or `null`. */
  #images = [];
  /** The direction of the next shaping of a font file. */
  #rtl = false;
  /**
   * Makes the file with the fonts of the tree. `fonts` has the read file of each face with bytes,
   * from `openFont`.
   */
  constructor(tree, fonts) {
    registerStandardFonts();
    const doc = new PDFDocument({
      pdfVersion: "1.7",
      tagged: true,
      lang: tree.lang,
      displayTitle: true,
      info: {
        ...tree.title === null ? null : { Title: tree.title },
        ...typeof tree.author === "string" ? { Author: tree.author } : null,
        ...typeof tree.subject === "string" ? { Subject: tree.subject } : null,
        ...typeof tree.keywords === "string" ? { Keywords: tree.keywords } : null
      },
      autoFirstPage: false,
      font: null
    });
    if (tree.conformance === "pdf-ua-1") {
      doc.appendXML(
        '<rdf:Description xmlns:pdfuaid="http://www.aiim.org/pdfua/ns/id/" rdf:about=""><pdfuaid:part>1</pdfuaid:part></rdf:Description>'
      );
    }
    this.#doc = doc;
    const own = doc;
    this.#own = Array.isArray(own._buffer) && typeof own._finished === "boolean" ? own : null;
    this.#done = this.#own === null ? new Promise((resolve, reject) => {
      doc.on("data", (chunk) => this.#chunks.push(chunk));
      doc.on("end", resolve);
      doc.on("error", reject);
    }) : Promise.resolve();
    this.#faces = tree.fonts.faces.map((face, index) => {
      const name = `f${index}`;
      const font = face.standard === null ? fonts.get(face) ?? null : null;
      if (font !== null) {
        doc.registerFont(
          name,
          shapingFont(font, () => this.#rtl)
        );
        return {
          name,
          font,
          metrics: {
            ascent: font.ascent / font.unitsPerEm,
            descent: -font.descent / font.unitsPerEm,
            lineGap: font.lineGap / font.unitsPerEm
          },
          pdfFont: null,
          shaped: /* @__PURE__ */ new Map()
        };
      }
      const standard = face.standard ?? "Helvetica";
      this.#standardNames[index] = standard;
      const data = STANDARD_DATA.find((item) => item.name === standard) ?? Helvetica;
      doc.registerFont(name, standard);
      return {
        name,
        font: null,
        metrics: {
          ascent: data.ascender / 1e3,
          descent: -data.descender / 1e3,
          lineGap: (data.bbox[3] - data.bbox[1] - (data.ascender - data.descender)) / 1e3
        },
        pdfFont: null,
        shaped: /* @__PURE__ */ new Map()
      };
    });
    this.measurer = {
      width: (font, text, size, rtl) => this.#width(font, text, size, rtl === true),
      metrics: (font) => this.#faces[font].metrics,
      hasChar: (font, codePoint) => {
        const face = this.#faces[font].font;
        return face === null ? hasStandardChar(codePoint) : face.hasGlyphForCodePoint(codePoint);
      },
      missingWidth: (text, size) => countCharacters(text) * MISSING_WIDTH * size
    };
  }
  /** The shaped text of a face, from the cache of the face. `rtl` is for a font file only. */
  #shape(index, text, rtl) {
    const face = this.#faces[index];
    const key = rtl ? `${text}` : text;
    let shaped = face.shaped.get(key);
    if (shaped === void 0) {
      if (face.pdfFont === null) {
        face.pdfFont = this.#doc.font(face.name)._font;
      }
      this.#rtl = rtl;
      const [codes, positions] = face.font === null ? face.pdfFont.encode(text) : face.pdfFont.encode(text, FEATURES);
      const operands = [];
      let advance = 0;
      let offset = false;
      let hex = "";
      for (let i = 0; i < positions.length; i += 1) {
        const position = positions[i];
        advance += position.xAdvance;
        offset ||= position.xOffset !== 0 || position.yOffset !== 0;
        hex += codes[i];
        const kerning = position.xAdvance - position.advanceWidth;
        if (kerning !== 0) {
          operands.push(`<${hex}> ${num(-kerning)}`);
          hex = "";
        }
      }
      if (hex !== "") {
        operands.push(`<${hex}>`);
      }
      shaped = offset ? { advance, operands: null, codes, positions } : { advance, operands: operands.join(" "), codes: null, positions: null };
      if (face.shaped.size >= MAX_SHAPED_TEXTS) {
        face.shaped.clear();
      }
      face.shaped.set(key, shaped);
    }
    return shaped;
  }
  /**
   * The width of a text of a face in 1/1000 of the font size. A text from left to right is the
   * sum of its words and its spaces, so a text of the same words shapes nothing again. A font file
   * shapes a run from right to left as a whole: the order of its words is a part of the shaping.
   */
  #advance(index, text, rtl) {
    if (rtl) {
      return this.#shape(index, text, true).advance;
    }
    let at = text.indexOf(" ");
    if (at === -1) {
      return text === "" ? 0 : this.#shape(index, text, false).advance;
    }
    const space = this.#shape(index, " ", false).advance;
    let advance = 0;
    let start = 0;
    while (at !== -1) {
      if (at > start) {
        advance += this.#shape(index, text.slice(start, at), false).advance;
      }
      advance += space;
      start = at + 1;
      at = text.indexOf(" ", start);
    }
    return start < text.length ? advance + this.#shape(index, text.slice(start), false).advance : advance;
  }
  #width(font, text, size, rtl) {
    if (this.#faces[font].font !== null) {
      return this.#advance(font, text, rtl) * size / 1e3;
    }
    if (!NOT_ASCII.test(text)) {
      return this.#advance(font, text, false) * size / 1e3;
    }
    let advance = 0;
    let from = 0;
    for (let i = 0; i < text.length; ) {
      const code = text.codePointAt(i);
      const length = code > 65535 ? 2 : 1;
      if (!hasStandardChar(code)) {
        if (i > from) {
          advance += this.#advance(font, text.slice(from, i), false);
        }
        advance += MISSING_WIDTH * 1e3;
        from = i + length;
      }
      i += length;
    }
    if (from < text.length) {
      advance += this.#advance(font, text.slice(from), false);
    }
    return advance * size / 1e3;
  }
  /**
   * Opens the file of an image of the tree, and returns its size in pixels after its orientation.
   * `null` for a file that `pdfkit` cannot read, or that it reads with another size than the
   * check of `expected`. Each image opens one time, so the file has one image object for each
   * address.
   */
  openImage(index, data, expected) {
    let image;
    try {
      image = this.#doc.openImage(data);
    } catch {
      image = null;
    }
    const valid = image !== null && image.width === expected.width && image.height === expected.height;
    this.#images[index] = valid ? image : null;
    if (!valid) {
      return null;
    }
    const turned = (image.orientation ?? 1) > 4;
    return turned ? { width: image.height, height: image.width } : { width: image.width, height: image.height };
  }
  /**
   * Draws the pages of a layout, with the header and the footer of each page. The generator stops between
   * two pages when `due` returns `true`, and before and after the first draw of each image.
   */
  *drawSteps(layout, margins, due) {
    const doc = this.#doc;
    const root = doc.struct("Document");
    doc.addStructure(root);
    const structs = [];
    const ids = [];
    const elementOf = (id, bbox) => {
      let struct = structs[id];
      if (struct === void 0) {
        const element = layout.elements[id];
        const parent = element.parent === -1 ? root : elementOf(element.parent);
        const made = structs[id];
        if (made !== void 0) {
          return made;
        }
        struct = doc.struct(typeOf(element), {
          lang: element.lang ?? void 0,
          alt: element.alt ?? void 0,
          actual: element.actualText ?? void 0,
          title: element.role === "box" ? element.title ?? void 0 : void 0,
          bbox
        });
        if (element.role === "note") {
          const id2 = noteId(element.id);
          struct.dictionary.data.ID = new String(id2);
          ids.push([id2, struct]);
        }
        if (element.numbering !== null) {
          struct.dictionary.data.A = { O: "List", ListNumbering: element.numbering };
        }
        if (element.cell !== null) {
          this.#setCell(struct, element, ids);
        }
        parent.add(struct);
        structs[id] = struct;
        if (element.members !== null) {
          for (const member of element.members) {
            elementOf(member);
          }
        }
        if (element.notes !== null) {
          for (const note of element.notes) {
            elementOf(note);
          }
        }
      }
      return struct;
    };
    let outline = [];
    const drawn = /* @__PURE__ */ new Set();
    for (let index = 0; index < layout.pages.length; index += 1) {
      if (index > 0 && due()) {
        yield;
      }
      const page = layout.pages[index];
      doc.addPage({ size: [layout.width, layout.height], margin: 0 });
      for (const destination of page.destinations) {
        doc.addNamedDestination(destination.name, "XYZ", destination.x, destination.y, null);
      }
      for (const item of page.outline) {
        outline = outline.filter((entry) => entry.level < item.level);
        const parent = outline.length === 0 ? doc.outline : outline[outline.length - 1].item;
        const added = parent.addItem(item.title, {
          top: item.y,
          left: layout.width - item.x,
          zoom: 0,
          fit: false
        });
        outline.push({ level: item.level, item: added });
      }
      if (page.frames.length > 0) {
        doc.markContent("Artifact");
        for (const rect of page.frames) {
          if (rect.fill !== null) {
            doc.rect(rect.x, rect.y, rect.width, rect.height).fill(rect.fill);
          }
          if (rect.stroke !== null) {
            doc.save().lineWidth(1);
            doc.rect(rect.x + 0.5, rect.y + 0.5, rect.width - 1, rect.height - 1).stroke(rect.stroke);
            doc.restore();
          }
        }
        doc.endMarkedContent();
      }
      if (page.borders.length > 0) {
        doc.markContent("Artifact");
        for (const rect of page.borders) {
          doc.rect(rect.x, rect.y, rect.width, rect.height).fill(rect.fill ?? void 0);
        }
        doc.endMarkedContent();
      }
      for (const line of page.lines) {
        const fresh = line.image !== null && !drawn.has(line.image.image);
        if (fresh) {
          drawn.add(line.image.image);
          yield;
        }
        if (line.artifact) {
          this.#drawArtifactLine(line);
        } else {
          this.#drawLine(line, layout, elementOf);
        }
        if (fresh) {
          yield;
        }
      }
      const margin = margins[index];
      if (margin !== void 0) {
        this.#drawMargin(margin.header, "Top");
        this.#drawMargin(margin.footer, "Bottom");
      }
    }
    if (ids.length > 0) {
      ids.sort((a, b) => a[0] < b[0] ? -1 : 1);
      doc.getStructTreeRoot().data.IDTree = {
        Names: ids.flatMap(([name, struct]) => [new String(name), struct.dictionary])
      };
    }
  }
  /** Draws the lines of a header or a footer as one artifact of the page. */
  #drawMargin(lines, edge) {
    if (lines.length === 0) {
      return;
    }
    this.#doc.markContent("Artifact", { type: "Pagination", attached: [edge] });
    for (const line of lines) {
      for (const run2 of line.runs) {
        this.#drawRun(run2);
      }
    }
    this.#doc.endMarkedContent();
  }
  /** The table attributes and the id of the element of a cell. */
  #setCell(struct, element, ids) {
    const cell = element.cell;
    const attributes = { O: "Table" };
    if (cell.scope !== null) {
      attributes.Scope = cell.scope;
      const id = cellId(element.id);
      struct.dictionary.data.ID = new String(id);
      ids.push([id, struct]);
    }
    if (cell.rowSpan > 1) {
      attributes.RowSpan = cell.rowSpan;
    }
    if (cell.colSpan > 1) {
      attributes.ColSpan = cell.colSpan;
    }
    if (cell.headers !== null) {
      attributes.Headers = cell.headers.map((id) => new String(cellId(id)));
    }
    struct.dictionary.data.A = attributes;
  }
  /**
   * Draws a line that repeats content, such as a header row of a table on a next page: one
   * artifact, without structure elements and without links.
   */
  #drawArtifactLine(line) {
    const doc = this.#doc;
    doc.markContent("Artifact", { type: "Pagination" });
    for (const rect of line.backgrounds) {
      doc.rect(rect.x, rect.y, rect.width, rect.height).fill(rect.color);
    }
    for (const label of line.labels) {
      this.#drawMarker(label);
    }
    const image = line.image === null ? null : this.#images[line.image.image];
    if (line.image !== null && image !== null && image !== void 0) {
      const { x, y, width, height } = line.image;
      doc.image(image, x, y, { width, height });
    }
    for (const run2 of line.runs) {
      this.#drawRun(run2);
    }
    for (const rect of line.lines) {
      doc.rect(rect.x, rect.y, rect.width, rect.height).fill(rect.color);
    }
    doc.endMarkedContent();
  }
  #drawImage(image, elementOf) {
    const doc = this.#doc;
    const file = this.#images[image.image];
    if (file === null || file === void 0) {
      return;
    }
    if (image.element === -1) {
      doc.markContent("Artifact");
    } else {
      const bbox = [image.x, image.y, image.x + image.width, image.y + image.height];
      elementOf(image.element, bbox).add(doc.markStructureContent("Figure"));
    }
    doc.image(file, image.x, image.y, { width: image.width, height: image.height });
    doc.endMarkedContent();
  }
  #drawLabel(label, elementOf) {
    const doc = this.#doc;
    elementOf(label.element).add(doc.markStructureContent("Lbl"));
    this.#drawMarker(label);
    doc.endMarkedContent();
  }
  /** Draws the marker of a list item: its text or its shape. */
  #drawMarker(label) {
    const doc = this.#doc;
    const { marker, size, baseline, x, color } = label;
    if (marker.kind === "text") {
      for (const run2 of label.runs) {
        this.#drawRun(run2);
      }
    } else {
      doc.save().lineWidth(Math.max(0.5, size * MARKER_LINE));
      if (marker.kind === "disc" || marker.kind === "circle") {
        const radius = size * 0.36 / 2;
        doc.circle(x + radius, baseline - size * 0.3, radius);
        if (marker.kind === "disc") {
          doc.fill(color);
        } else {
          doc.stroke(color);
        }
      } else if (marker.kind === "square") {
        const side = size * 0.32;
        doc.rect(x, baseline - size * 0.3 - side / 2, side, side).fill(color);
      } else {
        const side = size * 0.72;
        const top = baseline - size * 0.62;
        doc.rect(x, top, side, side).stroke(color);
        if (marker.kind === "box" && marker.checked) {
          doc.moveTo(x + side * 0.2, top + side * 0.52).lineTo(x + side * 0.42, top + side * 0.76).lineTo(x + side * 0.82, top + side * 0.24).stroke(color);
        }
      }
      doc.restore();
    }
  }
  #drawRun(run2) {
    const doc = this.#doc;
    if (run2.missing) {
      const size = run2.size;
      const count = countCharacters(run2.text);
      doc.save().lineWidth(Math.max(0.5, size * 0.05));
      for (let i = 0; i < count; i += 1) {
        const x2 = run2.x + i * MISSING_WIDTH * size;
        doc.rect(
          x2 + size * 0.05,
          run2.baseline - size * 0.7,
          (MISSING_WIDTH - 0.1) * size,
          size * 0.7
        );
      }
      doc.stroke(run2.color).restore();
      return;
    }
    if (run2.text === "") {
      return;
    }
    const face = this.#faces[run2.font];
    const text = face.font === null && run2.rtl ? Array.from(run2.text).reverse().join("") : run2.text;
    const scale = run2.size / 1e3;
    const y = run2.baseline;
    let x = run2.x;
    const content = [];
    let pending = [];
    let moved = false;
    const flush = () => {
      if (pending.length > 0) {
        content.push(`[${pending.join(" ").replace(/> </g, "")}] TJ`);
        pending = [];
      }
    };
    const add = (shaped) => {
      if (shaped.operands !== null) {
        if (moved) {
          content.push(textMatrix(x, y));
          moved = false;
        }
        pending.push(shaped.operands);
        x += shaped.advance * scale;
        return;
      }
      const codes = shaped.codes;
      const positions = shaped.positions;
      for (let i = 0; i < positions.length; i += 1) {
        const position = positions[i];
        const kerning = position.xAdvance - position.advanceWidth;
        const operand = kerning === 0 ? `<${codes[i]}>` : `<${codes[i]}> ${num(-kerning)}`;
        if (position.xOffset !== 0 || position.yOffset !== 0) {
          flush();
          content.push(
            textMatrix(x + position.xOffset * scale, y - position.yOffset * scale),
            `[${operand}] TJ`
          );
          moved = true;
        } else {
          if (moved) {
            content.push(textMatrix(x, y));
            moved = false;
          }
          pending.push(operand);
        }
        x += position.xAdvance * scale;
      }
    };
    if (face.font !== null && run2.rtl) {
      add(this.#shape(run2.font, text, true));
    } else {
      let start = 0;
      let at = text.indexOf(" ");
      while (at !== -1) {
        if (at > start) {
          add(this.#shape(run2.font, text.slice(start, at), false));
        }
        add(this.#shape(run2.font, " ", false));
        start = at + 1;
        at = text.indexOf(" ", start);
      }
      if (start < text.length) {
        add(this.#shape(run2.font, text.slice(start), false));
      }
    }
    flush();
    const font = face.pdfFont;
    if (face.font === null) {
      this.#standard.add(this.#standardNames[run2.font]);
    }
    const fonts = doc.page.fonts;
    if (fonts[font.id] === void 0) {
      fonts[font.id] = font.ref();
    }
    doc.fillColor(run2.color).addContent(
      `BT
${textMatrix(run2.x, y)}
/${font.id} ${num(run2.size)} Tf
${content.join("\n")}
ET`
    );
  }
  #drawLine(line, layout, elementOf) {
    const doc = this.#doc;
    for (const label of line.labels) {
      this.#drawLabel(label, elementOf);
    }
    if (line.image !== null) {
      this.#drawImage(line.image, elementOf);
    }
    if (line.backgrounds.length > 0) {
      doc.markContent("Artifact");
      for (const rect of line.backgrounds) {
        doc.rect(rect.x, rect.y, rect.width, rect.height).fill(rect.color);
      }
      doc.endMarkedContent();
    }
    let open = -1;
    for (const run2 of line.runs) {
      if (run2.missing || run2.rtl || run2.actualText !== null) {
        if (open !== -1) {
          doc.endMarkedContent();
          open = -1;
        }
        elementOf(run2.element).add(
          doc.markStructureContent("Span", { actual: run2.actualText ?? run2.text })
        );
        this.#drawRun(run2);
        doc.endMarkedContent();
        continue;
      }
      if (run2.element !== open) {
        if (open !== -1) {
          doc.endMarkedContent();
        }
        const struct = elementOf(run2.element);
        struct.add(doc.markStructureContent(typeOf(layout.elements[run2.element])));
        open = run2.element;
      }
      this.#drawRun(run2);
    }
    if (open !== -1) {
      doc.endMarkedContent();
    }
    if (line.lines.length > 0) {
      doc.markContent("Artifact");
      for (const rect of line.lines) {
        doc.rect(rect.x, rect.y, rect.width, rect.height).fill(rect.color);
      }
      doc.endMarkedContent();
    }
    for (const area of line.links) {
      const element = layout.elements[area.element];
      const contents = new String(element.title ?? element.url ?? "");
      const options = { structParent: elementOf(area.element), Contents: contents };
      if (element.destination !== null) {
        doc.goTo(area.x, area.y, area.width, area.height, element.destination, options);
      } else if (element.url !== null) {
        doc.link(area.x, area.y, area.width, area.height, element.url, options);
      }
    }
  }
  /** The names of the standard fonts with text in the file. A standard font is not in the file. */
  standardFonts() {
    return [...this.#standard];
  }
  /** Ends the file and returns its bytes. */
  async finish() {
    this.#doc.end();
    const own = this.#own;
    if (own !== null) {
      for (const chunk of own._buffer) {
        this.#chunks.push(chunk);
      }
      own._buffer = [];
      if (!own._finished) {
        await new Promise((resolve, reject) => {
          this.#doc.on("data", (chunk) => this.#chunks.push(chunk));
          this.#doc.on("end", resolve);
          this.#doc.on("error", reject);
        });
      }
    }
    await this.#done;
    let length = 0;
    for (const chunk of this.#chunks) {
      length += chunk.length;
    }
    const bytes = new Uint8Array(length);
    let offset = 0;
    for (const chunk of this.#chunks) {
      bytes.set(chunk, offset);
      offset += chunk.length;
    }
    return bytes;
  }
};

// src/tick.ts
var SLICE = 16;
var now = () => performance.now();
function createTicker(clock = now) {
  let last = clock();
  const due = () => clock() - last >= SLICE;
  const { setImmediate } = globalThis;
  let next;
  let close = () => {
  };
  if (typeof setImmediate === "function") {
    next = () => new Promise((resolve) => {
      setImmediate(resolve);
    });
  } else if (typeof MessageChannel === "function") {
    const channel = new MessageChannel();
    const waiting = [];
    channel.port1.onmessage = () => waiting.shift()?.();
    next = () => new Promise((resolve) => {
      waiting.push(resolve);
      channel.port2.postMessage(null);
    });
    close = () => {
      channel.port1.close();
      channel.port2.close();
    };
  } else {
    next = () => new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
  }
  const pause = async () => {
    await next();
    last = clock();
  };
  return { due, pause, close };
}

// src/render.ts
var PDF_TYPE = "application/pdf";
function checkSignal2(signal) {
  if (signal !== void 0 && signal.aborted) {
    throw signal.reason;
  }
}
async function run(steps, ticker, signal) {
  let step = steps.next();
  while (!step.done) {
    await ticker.pause();
    checkSignal2(signal);
    step = steps.next();
  }
  return step.value;
}
function marginTexts(value) {
  if (typeof value === "string") {
    return { center: value };
  }
  if (typeof value !== "object" || value === null) {
    return null;
  }
  const part = (text) => typeof text === "string" ? text : null;
  return { start: part(value.start), center: part(value.center), end: part(value.end) };
}
async function renderPDFBytes(input, options) {
  const settings = resolveOptions(options);
  const document = resolveInput(input, settings.codeFont ?? void 0);
  if (!hasPlatformBytes()) {
    throw new PDFSmithError(
      "The render cannot run in this environment: its byte arrays are not the byte arrays of the platform. This is the case in jsdom, and the file would be broken there. Run the render in a browser or in Node without jsdom, for example in a test environment of Node.",
      "environment"
    );
  }
  const { signal, onReport, header, footer, maxPages } = settings;
  const onPage = (count) => {
    if (count > maxPages) {
      throw new PDFSmithError(
        `The file needs more than ${maxPages} pages, and the option \`maxPages\` is ${maxPages}. The render stops, so a small input cannot ask for a large file. Make the input shorter, or pass a higher number.`,
        "page-limit"
      );
    }
  };
  if (settings.conformance !== null) {
    checkAccessibleInput(document);
  }
  checkSignal2(signal);
  const report = (entry) => {
    onReport?.(entry);
  };
  for (const src of document.withoutAlt) {
    report({ reason: "alt", src });
  }
  for (const heading of document.skippedHeadings) {
    report({ reason: "heading", ...heading });
  }
  for (const anchor of document.missingAnchors) {
    report({ reason: "anchor", anchor });
  }
  const fonts = createFontSet(settings.fonts, settings.font, settings.codeFont);
  const files = /* @__PURE__ */ new Map();
  for (const face of settings.fonts) {
    const file = openFont(face.data);
    if (file === null) {
      throw new PDFSmithError(
        `The font file of the family "${face.family}" in the option \`fonts\` cannot be read. The render reads TrueType and OpenType files with one font, and it embeds a subset of the font. Pass the bytes of a .ttf or .otf file, or remove the item.`,
        "invalid-option"
      );
    }
    files.set(face, file);
  }
  const sources = document.images;
  const loaded = await loadImages(sources, settings);
  checkSignal2(signal);
  const ticker = createTicker();
  try {
    const empty = {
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
      direction: document.direction
    };
    const surface = new PDFSurface(empty, files);
    const images = sources.map((src, index) => {
      const image = loaded.get(src);
      const size = image === void 0 ? null : surface.openImage(index, image.data, image);
      if (size === null) {
        if (image !== void 0) {
          settings.onImageError?.(src, notImage());
        }
        report({ reason: "image", src });
        return { src, data: null, width: 0, height: 0 };
      }
      return { src, data: image.data, width: size.width, height: size.height };
    });
    const tree = { ...empty, images };
    const layout = await run(
      layoutSteps(tree, surface.measurer, { signal, onPage }, ticker.due),
      ticker,
      signal
    );
    const pageCount = layout.pages.length;
    const headings = header === void 0 && footer === void 0 ? [] : headingsOfPages(layout.pages);
    const footers = header === void 0 && footer === void 0 ? { lines: [], missing: [], missingFonts: [] } : layoutMargins(
      tree,
      surface.measurer,
      layout.pages.map((_, index) => {
        const page = { pageNumber: index + 1, pageCount, headings: headings[index] };
        return {
          header: header === void 0 ? null : marginTexts(header(page)),
          footer: footer === void 0 ? null : marginTexts(footer(page))
        };
      })
    );
    const reported = /* @__PURE__ */ new Set();
    for (const font of [...layout.missingFonts, ...footers.missingFonts]) {
      const key = `${font.family.toLowerCase()} ${font.bold} ${font.italic}`;
      if (!reported.has(key)) {
        reported.add(key);
        report({
          reason: "font",
          family: font.family,
          weight: font.bold ? "bold" : "normal",
          style: font.italic ? "italic" : "normal"
        });
      }
    }
    const missing = /* @__PURE__ */ new Set();
    for (const character of [...layout.missing, ...footers.missing]) {
      if (!missing.has(character)) {
        missing.add(character);
        report({ reason: "glyph", character });
      }
    }
    checkSignal2(signal);
    await run(surface.drawSteps(layout, footers.lines, ticker.due), ticker, signal);
    checkSignal2(signal);
    if (settings.conformance !== null) {
      checkAccessibleFonts(surface.standardFonts());
    }
    const bytes = await packFile(await surface.finish());
    checkSignal2(signal);
    return bytes;
  } finally {
    ticker.close();
  }
}
async function renderPDF(input, options) {
  const bytes = await renderPDFBytes(input, options);
  return new Blob([bytes], { type: PDF_TYPE });
}
export {
  PDFSmithError,
  checkRenderInput,
  checkRenderOptions,
  countTableColumns,
  hasPlatformBytes,
  renderPDF,
  renderPDFBytes
};
//# sourceMappingURL=index.js.map