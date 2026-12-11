"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/testing/index.ts
var testing_exports = {};
__export(testing_exports, {
  PDFName: () => PDFName,
  PDFRef: () => PDFRef,
  PDFStream: () => PDFStream,
  PDFString: () => PDFString,
  dataUrl: () => dataUrl,
  flattenElements: () => flattenElements,
  makeJPEG: () => makeJPEG,
  makePNG: () => makePNG,
  pageText: () => pageText,
  readPDF: () => readPDF,
  withChunk: () => withChunk,
  withSegment: () => withSegment
});
module.exports = __toCommonJS(testing_exports);

// src/PDFSmithError.ts
var PDFSmithError = class extends Error {
  /** The cause of the error. A program reads it to select its answer. */
  code;
  constructor(message, code) {
    super(`pdfsmith: ${message}`);
    this.name = "PDFSmithError";
    this.code = code;
  }
};

// src/testing/readPDF.ts
var PDFName = class {
  constructor(name) {
    this.name = name;
  }
  name;
};
var PDFRef = class {
  constructor(num) {
    this.num = num;
  }
  num;
};
var PDFString = class {
  constructor(bytes) {
    this.bytes = bytes;
  }
  bytes;
  /** The text: UTF-16BE with a byte order mark, or one byte for each character. */
  get text() {
    const { bytes } = this;
    if (bytes.length >= 2 && bytes[0] === 254 && bytes[1] === 255) {
      let text = "";
      for (let i = 2; i + 1 < bytes.length; i += 2) {
        text += String.fromCharCode(bytes[i] * 256 + bytes[i + 1]);
      }
      return text;
    }
    return String.fromCharCode(...bytes);
  }
};
var PDFStream = class {
  constructor(dict, raw) {
    this.dict = dict;
    this.raw = raw;
  }
  dict;
  raw;
};
var PDFOperator = class {
  constructor(op) {
    this.op = op;
  }
  op;
};
var WHITE = /* @__PURE__ */ new Set([0, 9, 10, 12, 13, 32]);
var DELIMITERS = /* @__PURE__ */ new Set([40, 41, 60, 62, 91, 93, 123, 125, 47, 37]);
var Parser = class {
  constructor(bytes, pos = 0) {
    this.bytes = bytes;
    this.pos = pos;
  }
  bytes;
  skipWhite() {
    const { bytes } = this;
    while (this.pos < bytes.length) {
      const byte = bytes[this.pos];
      if (WHITE.has(byte)) {
        this.pos += 1;
      } else if (byte === 37) {
        while (this.pos < bytes.length && bytes[this.pos] !== 10 && bytes[this.pos] !== 13) {
          this.pos += 1;
        }
      } else {
        break;
      }
    }
  }
  atEnd() {
    this.skipWhite();
    return this.pos >= this.bytes.length;
  }
  /** Reads one value. In a content stream, a word is an operator. */
  value() {
    this.skipWhite();
    const { bytes } = this;
    const byte = bytes[this.pos];
    if (byte === 47) {
      this.pos += 1;
      let name = "";
      while (this.pos < bytes.length && !WHITE.has(bytes[this.pos]) && !DELIMITERS.has(bytes[this.pos])) {
        if (bytes[this.pos] === 35) {
          name += String.fromCharCode(
            parseInt(String.fromCharCode(bytes[this.pos + 1], bytes[this.pos + 2]), 16)
          );
          this.pos += 3;
        } else {
          name += String.fromCharCode(bytes[this.pos]);
          this.pos += 1;
        }
      }
      return new PDFName(name);
    }
    if (byte === 40) {
      return this.literalString();
    }
    if (byte === 60) {
      if (bytes[this.pos + 1] === 60) {
        this.pos += 2;
        return this.dict();
      }
      this.pos += 1;
      let hex = "";
      while (bytes[this.pos] !== 62) {
        if (!WHITE.has(bytes[this.pos])) {
          hex += String.fromCharCode(bytes[this.pos]);
        }
        this.pos += 1;
      }
      this.pos += 1;
      if (hex.length % 2 === 1) {
        hex += "0";
      }
      const out = new Uint8Array(hex.length / 2);
      for (let i = 0; i < out.length; i += 1) {
        out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
      }
      return new PDFString(out);
    }
    if (byte === 91) {
      this.pos += 1;
      const array = [];
      for (; ; ) {
        this.skipWhite();
        if (bytes[this.pos] === 93) {
          this.pos += 1;
          return array;
        }
        array.push(this.value());
        this.foldReference(array);
      }
    }
    let word = "";
    while (this.pos < bytes.length && !WHITE.has(bytes[this.pos]) && !DELIMITERS.has(bytes[this.pos])) {
      word += String.fromCharCode(bytes[this.pos]);
      this.pos += 1;
    }
    if (/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(word)) {
      return Number(word);
    }
    if (word === "true" || word === "false") {
      return word === "true";
    }
    if (word === "null") {
      return null;
    }
    if (word === "") {
      throw new Error(`Unexpected byte ${byte} at ${this.pos}`);
    }
    return new PDFOperator(word);
  }
  /** Turns the last three values `num gen R` into a reference. */
  foldReference(list) {
    const last = list[list.length - 1];
    if (last instanceof PDFOperator && last.op === "R" && list.length >= 3) {
      const num = list[list.length - 3];
      list.splice(list.length - 3, 3, new PDFRef(num));
    }
  }
  dict() {
    const out = {};
    for (; ; ) {
      this.skipWhite();
      if (this.bytes[this.pos] === 62 && this.bytes[this.pos + 1] === 62) {
        this.pos += 2;
        return out;
      }
      const key = this.value();
      const values = [this.value()];
      const save = this.pos;
      const second = this.peekWord();
      if (typeof values[0] === "number" && /^\d+$/.test(second)) {
        this.value();
        const third = this.peekWord();
        if (third === "R") {
          this.value();
          values[0] = new PDFRef(values[0]);
        } else {
          this.pos = save;
        }
      }
      out[key.name] = values[0];
    }
  }
  peekWord() {
    const save = this.pos;
    this.skipWhite();
    let word = "";
    while (this.pos < this.bytes.length && !WHITE.has(this.bytes[this.pos]) && !DELIMITERS.has(this.bytes[this.pos])) {
      word += String.fromCharCode(this.bytes[this.pos]);
      this.pos += 1;
    }
    this.pos = save;
    return word;
  }
  literalString() {
    const { bytes } = this;
    this.pos += 1;
    const out = [];
    let depth = 1;
    while (this.pos < bytes.length) {
      const byte = bytes[this.pos];
      this.pos += 1;
      if (byte === 92) {
        const next = bytes[this.pos];
        this.pos += 1;
        const escapes = { 110: 10, 114: 13, 116: 9, 98: 8, 102: 12 };
        if (escapes[next] !== void 0) {
          out.push(escapes[next]);
        } else if (next >= 48 && next <= 55) {
          let octal = String.fromCharCode(next);
          while (octal.length < 3 && bytes[this.pos] >= 48 && bytes[this.pos] <= 55) {
            octal += String.fromCharCode(bytes[this.pos]);
            this.pos += 1;
          }
          out.push(parseInt(octal, 8) % 256);
        } else if (next === 10 || next === 13) {
          if (next === 13 && bytes[this.pos] === 10) {
            this.pos += 1;
          }
        } else {
          out.push(next);
        }
      } else if (byte === 40) {
        depth += 1;
        out.push(byte);
      } else if (byte === 41) {
        depth -= 1;
        if (depth === 0) {
          break;
        }
        out.push(byte);
      } else {
        out.push(byte);
      }
    }
    return new PDFString(new Uint8Array(out));
  }
};
var decoder = new TextDecoder("latin1");
function latin1(bytes) {
  return decoder.decode(bytes);
}
async function inflate(data) {
  const source = new ReadableStream({
    start(controller) {
      controller.enqueue(data);
      controller.close();
    }
  });
  const reader = source.pipeThrough(new DecompressionStream("deflate")).getReader();
  const chunks = [];
  let length = 0;
  for (let read = await reader.read(); !read.done; read = await reader.read()) {
    chunks.push(read.value);
    length += read.value.length;
  }
  const out = new Uint8Array(length);
  let offset = 0;
  for (const chunk2 of chunks) {
    out.set(chunk2, offset);
    offset += chunk2.length;
  }
  return out;
}
var WIN_ANSI = {
  128: 8364,
  130: 8218,
  131: 402,
  132: 8222,
  133: 8230,
  134: 8224,
  135: 8225,
  136: 710,
  137: 8240,
  138: 352,
  139: 8249,
  140: 338,
  142: 381,
  145: 8216,
  146: 8217,
  147: 8220,
  148: 8221,
  149: 8226,
  150: 8211,
  151: 8212,
  152: 732,
  153: 8482,
  154: 353,
  155: 8250,
  156: 339,
  158: 382,
  159: 376
};
function multiply(m, n) {
  return [
    m[0] * n[0] + m[1] * n[2],
    m[0] * n[1] + m[1] * n[3],
    m[2] * n[0] + m[3] * n[2],
    m[2] * n[1] + m[3] * n[3],
    m[4] * n[0] + m[5] * n[2] + n[4],
    m[4] * n[1] + m[5] * n[3] + n[5]
  ];
}
function apply(m, x, y) {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}
function colorHex(values) {
  return `#${values.slice(0, 3).map(
    (value) => Math.round(value * 255).toString(16).padStart(2, "0")
  ).join("").toUpperCase()}`;
}
async function readPDF(bytes) {
  const text = bytes instanceof Uint8Array ? latin1(bytes) : "";
  const version = /^%PDF-(\d\.\d)/.exec(text)?.[1] ?? "";
  const startText = /startxref\s+(\d+)/.exec(text.slice(text.lastIndexOf("startxref")))?.[1];
  if (version === "" || startText === void 0) {
    throw new PDFSmithError(
      "The argument of `readPDF` is not the bytes of a PDF file. The reader needs the header `%PDF-` at the start and the entry `startxref` at the end. Pass the `Uint8Array` that `renderPDFBytes` returns.",
      "invalid-file"
    );
  }
  const start = Number(startText);
  const offsets = /* @__PURE__ */ new Map();
  const cache = /* @__PURE__ */ new Map();
  const objectAt = (offset) => {
    const parser = new Parser(bytes, offset);
    parser.value();
    parser.value();
    parser.value();
    const value = parser.value();
    if (value !== null && typeof value === "object" && !(value instanceof PDFName) && !Array.isArray(value) && !(value instanceof PDFString) && !(value instanceof PDFRef) && !(value instanceof PDFStream)) {
      parser.skipWhite();
      if (latin1(bytes.subarray(parser.pos, parser.pos + 6)) === "stream") {
        let dataStart = parser.pos + 6;
        if (bytes[dataStart] === 13) {
          dataStart += 1;
        }
        if (bytes[dataStart] === 10) {
          dataStart += 1;
        }
        const lengthValue = value.Length;
        const length = lengthValue instanceof PDFRef ? object(lengthValue.num) : lengthValue;
        return new PDFStream(value, bytes.subarray(dataStart, dataStart + length));
      }
    }
    return value;
  };
  const object = (num) => {
    if (cache.has(num)) {
      return cache.get(num);
    }
    const value = objectAt(offsets.get(num));
    cache.set(num, value);
    return value;
  };
  let trailer;
  if (text.startsWith("xref", start)) {
    let pos = start + 4;
    const lines = text.slice(pos, text.indexOf("trailer", pos)).trim().split(/\r?\n/);
    for (let i = 0; i < lines.length; ) {
      const [first, count] = lines[i].trim().split(/\s+/).map(Number);
      for (let k = 0; k < count; k += 1) {
        const [offset, , kind] = lines[i + 1 + k].trim().split(/\s+/);
        if (kind === "n") {
          offsets.set(first + k, Number(offset));
        }
      }
      i += count + 1;
    }
    pos = text.indexOf("trailer", start) + 7;
    trailer = new Parser(bytes, pos).value();
  } else {
    const table = objectAt(start);
    trailer = table.dict;
    const rows = await inflate(table.raw);
    const widths = table.dict.W;
    const row = widths[0] + widths[1] + widths[2];
    const field = (at, width) => {
      let value = 0;
      for (let i = 0; i < width; i += 1) {
        value = value * 256 + rows[at + i];
      }
      return value;
    };
    const packed = /* @__PURE__ */ new Map();
    for (let num = 0; num * row < rows.length; num += 1) {
      const at = num * row;
      const type = field(at, widths[0]);
      if (type === 1) {
        offsets.set(num, field(at + widths[0], widths[1]));
      } else if (type === 2) {
        const stream = field(at + widths[0], widths[1]);
        packed.set(stream, [...packed.get(stream) ?? [], num]);
      }
    }
    for (const stream of packed.keys()) {
      const container = object(stream);
      const data = await inflate(container.raw);
      const header = new Parser(data, 0);
      const first = container.dict.First;
      for (let i = 0; i < container.dict.N; i += 1) {
        const num = header.value();
        const offset = header.value();
        cache.set(num, new Parser(data, first + offset).value());
      }
    }
  }
  const resolve = (value) => value instanceof PDFRef ? object(value.num) : value;
  const dictOf = (value) => {
    const resolved = resolve(value);
    return resolved instanceof PDFStream ? resolved.dict : resolved ?? {};
  };
  const nameOf = (value) => {
    const resolved = resolve(value);
    return resolved instanceof PDFName ? resolved.name : null;
  };
  const stringOf = (value) => {
    const resolved = resolve(value);
    return resolved instanceof PDFString ? resolved.text : null;
  };
  const streamData = async (value) => {
    const stream = resolve(value);
    const filter = nameOf(stream.dict.Filter);
    return filter === "FlateDecode" ? inflate(stream.raw) : stream.raw;
  };
  const root = dictOf(trailer.Root);
  const info = dictOf(trailer.Info);
  const pageRefs = [];
  const collect = (value) => {
    const node = dictOf(value);
    if (nameOf(node.Type) === "Pages") {
      for (const kid of node.Kids) {
        collect(kid);
      }
    } else if (value instanceof PDFRef) {
      pageRefs.push(value.num);
    }
  };
  collect(root.Pages);
  const pageIndex = (value) => value instanceof PDFRef ? pageRefs.indexOf(value.num) : -1;
  const fontInfos = /* @__PURE__ */ new Map();
  const decoders = /* @__PURE__ */ new Map();
  const fontOf = async (ref) => {
    if (!decoders.has(ref.num)) {
      const font = dictOf(ref);
      const subtype = nameOf(font.Subtype) ?? "";
      const name = nameOf(font.BaseFont) ?? "";
      let embedded = false;
      let decode;
      if (subtype === "Type0") {
        const descendant = dictOf(resolve(font.DescendantFonts)[0]);
        const descriptor = dictOf(descendant.FontDescriptor);
        embedded = descriptor.FontFile2 !== void 0 || descriptor.FontFile3 !== void 0;
        const map = /* @__PURE__ */ new Map();
        if (font.ToUnicode !== void 0) {
          const cmap = new Parser(await streamData(font.ToUnicode));
          const tokens = [];
          while (!cmap.atEnd()) {
            tokens.push(cmap.value());
          }
          const code = (value) => {
            const data = value.bytes;
            return data.length === 1 ? data[0] : data[0] * 256 + data[1];
          };
          const unicode = (value) => {
            const data = value.bytes;
            let out = "";
            for (let i = 0; i + 1 < data.length; i += 2) {
              out += String.fromCharCode(data[i] * 256 + data[i + 1]);
            }
            return out;
          };
          for (let i = 0; i < tokens.length; i += 1) {
            const token = tokens[i];
            if (token instanceof PDFOperator && token.op === "beginbfchar") {
              for (i += 1; !(tokens[i] instanceof PDFOperator); i += 2) {
                map.set(code(tokens[i]), unicode(tokens[i + 1]));
              }
            } else if (token instanceof PDFOperator && token.op === "beginbfrange") {
              for (i += 1; !(tokens[i] instanceof PDFOperator); i += 3) {
                const low = code(tokens[i]);
                const high = code(tokens[i + 1]);
                const target = tokens[i + 2];
                for (let c = low; c <= high; c += 1) {
                  if (Array.isArray(target)) {
                    map.set(c, unicode(target[c - low]));
                  } else {
                    const base = unicode(target);
                    map.set(
                      c,
                      base.slice(0, -1) + String.fromCharCode(base.charCodeAt(base.length - 1) + c - low)
                    );
                  }
                }
              }
            }
          }
        }
        decode = (data) => {
          let out = "";
          for (let i = 0; i + 1 < data.length; i += 2) {
            out += map.get(data[i] * 256 + data[i + 1]) ?? "\uFFFD";
          }
          return out;
        };
      } else {
        decode = (data) => {
          let out = "";
          for (const byte of data) {
            out += String.fromCharCode(WIN_ANSI[byte] ?? byte);
          }
          return out;
        };
      }
      const fontInfo = { name, subtype, embedded };
      fontInfos.set(ref.num, fontInfo);
      decoders.set(ref.num, decode);
    }
    return { info: fontInfos.get(ref.num), decode: decoders.get(ref.num) };
  };
  const pages = [];
  const unmarkedTexts = [];
  const markedText = [];
  for (const ref of pageRefs) {
    const page = dictOf(new PDFRef(ref));
    const box = resolve(page.MediaBox);
    const [width, height] = [box[2] - box[0], box[3] - box[1]];
    const resources = dictOf(page.Resources);
    const fontDict = dictOf(resources.Font);
    const fontNames = [];
    for (const key of Object.keys(fontDict)) {
      fontNames.push((await fontOf(fontDict[key])).info.name);
    }
    const contents = resolve(page.Contents);
    const streams = Array.isArray(contents) ? contents : [page.Contents];
    const parts = [];
    for (const stream of streams) {
      parts.push(await streamData(stream));
    }
    const data = new Uint8Array(parts.reduce((sum, part) => sum + part.length + 1, 0));
    let offset = 0;
    for (const part of parts) {
      data.set(part, offset);
      offset += part.length + 1;
      data[offset - 1] = 10;
    }
    const texts = [];
    const rects = [];
    const images = [];
    const xobjects = dictOf(resources.XObject);
    const marks = /* @__PURE__ */ new Map();
    const actuals = /* @__PURE__ */ new Map();
    const parser = new Parser(data);
    const operands = [];
    let ctm = [1, 0, 0, 1, 0, 0];
    const stack = [];
    let tm = [1, 0, 0, 1, 0, 0];
    let font = null;
    let size = 0;
    let fill = "#000000";
    let stroke = "#000000";
    const marked = [];
    let path = [];
    let points = [];
    const currentMcid = () => {
      for (let i = marked.length - 1; i >= 0; i -= 1) {
        if (marked[i].mcid !== null) {
          return marked[i].mcid;
        }
      }
      return null;
    };
    const artifact = () => marked.find((item) => item.tag === "Artifact") ?? null;
    const currentActual = () => {
      for (let i = marked.length - 1; i >= 0; i -= 1) {
        if (marked[i].actual !== null) {
          return marked[i].actual;
        }
      }
      return null;
    };
    while (!parser.atEnd()) {
      const token = parser.value();
      if (!(token instanceof PDFOperator)) {
        operands.push(token);
        continue;
      }
      const args = operands.splice(0);
      switch (token.op) {
        case "q":
          stack.push({ ctm, fill, stroke });
          break;
        case "Q":
          ({ ctm, fill, stroke } = stack.pop());
          break;
        case "cm":
          ctm = multiply(args, ctm);
          break;
        case "BT":
          tm = [1, 0, 0, 1, 0, 0];
          break;
        case "Tm":
          tm = args;
          break;
        case "Tf":
          font = await fontOf(dictOf(resources.Font)[args[0].name]);
          size = args[1];
          break;
        case "rg":
        case "sc":
        case "scn":
          if (args.length >= 3) {
            fill = colorHex(args);
          }
          break;
        case "RG":
        case "SC":
        case "SCN":
          if (args.length >= 3) {
            stroke = colorHex(args);
          }
          break;
        case "TJ":
        case "Tj": {
          const items = token.op === "TJ" ? args[0] : [args[0]];
          let value = "";
          for (const item2 of items) {
            if (item2 instanceof PDFString) {
              value += font.decode(item2.bytes);
            }
          }
          const [x, y] = apply(multiply(tm, ctm), 0, 0);
          const mcid = currentMcid();
          const art = artifact();
          const item = {
            text: value,
            x,
            y: height - y,
            font: font.info.name,
            size,
            color: fill,
            mcid,
            artifact: art !== null,
            artifactType: art?.type ?? null,
            marked: mcid !== null || art !== null,
            actualText: currentActual()
          };
          texts.push(item);
          if (!item.marked) {
            unmarkedTexts.push(item);
          }
          if (mcid !== null) {
            marks.set(mcid, (marks.get(mcid) ?? "") + value);
          }
          break;
        }
        case "re":
          path.push(args);
          break;
        case "m":
        case "l":
          points.push([args[0], args[1]]);
          break;
        case "c":
          points.push(
            [args[0], args[1]],
            [args[2], args[3]],
            [args[4], args[5]]
          );
          break;
        case "Do": {
          const ref2 = xobjects[args[0].name];
          const xobject = dictOf(ref2);
          if (nameOf(xobject.Subtype) === "Image") {
            const [x1, y1] = apply(ctm, 0, 0);
            const [x2, y2] = apply(ctm, 1, 1);
            const art = artifact();
            images.push({
              x: Math.min(x1, x2),
              y: height - Math.max(y1, y2),
              width: Math.abs(x2 - x1),
              height: Math.abs(y2 - y1),
              object: ref2 instanceof PDFRef ? ref2.num : -1,
              pixelWidth: xobject.Width,
              pixelHeight: xobject.Height,
              filter: nameOf(xobject.Filter),
              colorSpace: nameOf(xobject.ColorSpace),
              softMask: xobject.SMask !== void 0,
              mcid: currentMcid(),
              artifact: art !== null
            });
          }
          break;
        }
        case "f":
        case "f*":
        case "S":
        case "B": {
          if (points.length > 0) {
            const matrix = ctm;
            const mapped = points.map(([px, py]) => apply(matrix, px, py));
            const xs = mapped.map((point) => point[0]);
            const ys = mapped.map((point) => point[1]);
            rects.push({
              x: Math.min(...xs),
              y: height - Math.max(...ys),
              width: Math.max(...xs) - Math.min(...xs),
              height: Math.max(...ys) - Math.min(...ys),
              color: token.op === "S" ? stroke : fill,
              stroke: token.op === "S",
              artifact: artifact() !== null,
              mcid: currentMcid(),
              path: true
            });
            points = [];
          }
          for (const [x, y, w, h] of path) {
            const [x1, y1] = apply(ctm, x, y);
            const [x2, y2] = apply(ctm, x + w, y + h);
            rects.push({
              x: Math.min(x1, x2),
              y: height - Math.max(y1, y2),
              width: Math.abs(x2 - x1),
              height: Math.abs(y2 - y1),
              color: token.op === "S" ? stroke : fill,
              stroke: token.op === "S",
              artifact: artifact() !== null,
              mcid: currentMcid(),
              path: false
            });
          }
          path = [];
          break;
        }
        case "n":
          path = [];
          points = [];
          break;
        case "BMC":
          marked.push({ tag: args[0].name, mcid: null, type: null, actual: null });
          break;
        case "BDC": {
          const properties = args[1];
          const mcid = typeof properties?.MCID === "number" ? properties.MCID : null;
          const actual = stringOf(properties?.ActualText);
          marked.push({
            tag: args[0].name,
            mcid,
            type: nameOf(properties?.Type),
            actual
          });
          if (mcid !== null && actual !== null) {
            actuals.set(mcid, actual);
          }
          break;
        }
        case "EMC":
          marked.pop();
          break;
        default:
          break;
      }
    }
    const links = [];
    for (const annotation of resolve(page.Annots) ?? []) {
      const dict = dictOf(annotation);
      if (nameOf(dict.Subtype) !== "Link") {
        continue;
      }
      const [x1, y1, x2, y2] = resolve(dict.Rect);
      const action = dictOf(dict.A);
      links.push({
        x: x1,
        y: height - y2,
        width: x2 - x1,
        height: y2 - y1,
        uri: nameOf(action.S) === "URI" ? stringOf(action.URI) : null,
        destination: nameOf(action.S) === "GoTo" ? stringOf(action.D) : null,
        contents: stringOf(dict.Contents),
        structParent: typeof dict.StructParent === "number"
      });
    }
    pages.push({ width, height, texts, rects, images, links, fonts: fontNames });
    for (const [mcid, actual] of actuals) {
      marks.set(mcid, actual);
    }
    markedText.push(marks);
  }
  const placeOf = (value) => {
    const array = resolve(value);
    if (!Array.isArray(array)) {
      return { page: -1, x: null, y: null };
    }
    const page = pageIndex(array[0]);
    const height = pages[page]?.height ?? 0;
    const kind = nameOf(array[1]);
    if (kind === "XYZ") {
      return {
        page,
        x: typeof array[2] === "number" ? array[2] : null,
        y: typeof array[3] === "number" ? height - array[3] : null
      };
    }
    return { page, x: null, y: null };
  };
  const destinations = /* @__PURE__ */ new Map();
  const names = dictOf(root.Names);
  const visitNames = (value) => {
    const node = dictOf(value);
    const list = resolve(node.Names);
    if (list !== void 0) {
      for (let i = 0; i + 1 < list.length; i += 2) {
        destinations.set(stringOf(list[i]) ?? "", placeOf(list[i + 1]));
      }
    }
    for (const kid of resolve(node.Kids) ?? []) {
      visitNames(kid);
    }
  };
  if (names.Dests !== void 0) {
    visitNames(names.Dests);
  }
  const outlineOf = (value) => {
    const entries = [];
    let item = value;
    while (item !== void 0) {
      const dict = dictOf(item);
      entries.push({
        title: stringOf(dict.Title) ?? "",
        ...placeOf(dict.Dest),
        children: outlineOf(dict.First)
      });
      item = dict.Next;
    }
    return entries;
  };
  const outline = root.Outlines === void 0 ? [] : outlineOf(dictOf(root.Outlines).First);
  const listOf = (value) => {
    const resolved = resolve(value);
    if (Array.isArray(resolved)) {
      return resolved;
    }
    return resolved === void 0 || resolved === null ? [] : [value];
  };
  const elementOf = (value, inheritedPage) => {
    const dict = dictOf(value);
    const page = dict.Pg === void 0 ? inheritedPage : pageIndex(dict.Pg);
    const children = [];
    const content = [];
    let annotations = 0;
    let textValue = "";
    const kids = listOf(dict.K);
    for (const kid of kids) {
      const resolved = resolve(kid);
      if (typeof resolved === "number") {
        content.push({ page, mcid: resolved });
        textValue += markedText[page]?.get(resolved) ?? "";
      } else if (resolved !== null && typeof resolved === "object" && !Array.isArray(resolved)) {
        const kidDict = resolved;
        const type = nameOf(kidDict.Type);
        if (type === "MCR") {
          const mcrPage = pageIndex(kidDict.Pg);
          content.push({ page: mcrPage, mcid: kidDict.MCID });
          textValue += markedText[mcrPage]?.get(kidDict.MCID) ?? "";
        } else if (type === "OBJR") {
          annotations += 1;
        } else {
          const child = elementOf(kid, page);
          children.push(child);
          textValue += child.text;
        }
      }
    }
    const attributes = {};
    const attributeDict = dictOf(dict.A);
    for (const key of Object.keys(attributeDict)) {
      const value2 = resolve(attributeDict[key]);
      if (value2 instanceof PDFName) {
        attributes[key] = value2.name;
      } else if (typeof value2 === "number") {
        attributes[key] = value2;
      } else if (Array.isArray(value2)) {
        attributes[key] = value2.every((item) => item instanceof PDFString) ? value2.map((item) => stringOf(item) ?? "") : value2;
      }
    }
    const actualText = stringOf(dict.ActualText);
    return {
      type: nameOf(dict.S) ?? "",
      lang: stringOf(dict.Lang),
      alt: stringOf(dict.Alt),
      actualText,
      title: stringOf(dict.T),
      attributes,
      id: stringOf(dict.ID),
      children,
      content,
      annotations,
      // The actual text of an element replaces the text of its content.
      text: actualText ?? textValue
    };
  };
  let structure = null;
  const ids = [];
  if (root.StructTreeRoot !== void 0) {
    const treeRoot = dictOf(root.StructTreeRoot);
    structure = listOf(treeRoot.K).map((kid) => elementOf(kid, -1));
    const names2 = resolve(dictOf(treeRoot.IDTree).Names) ?? [];
    for (let i = 0; i + 1 < names2.length; i += 2) {
      ids.push([stringOf(names2[i]) ?? "", nameOf(dictOf(names2[i + 1]).S) ?? ""]);
    }
  }
  let pdfUA = null;
  if (root.Metadata !== void 0) {
    const xmp = new TextDecoder().decode(await streamData(root.Metadata));
    const part = /<pdfuaid:part>\s*(\d+)\s*<\/pdfuaid:part>/.exec(xmp);
    pdfUA = part === null ? null : Number(part[1]);
  }
  return {
    version,
    pdfUA,
    title: stringOf(info.Title),
    author: stringOf(info.Author),
    subject: stringOf(info.Subject),
    keywords: stringOf(info.Keywords),
    lang: stringOf(root.Lang),
    marked: dictOf(root.MarkInfo).Marked === true,
    displayDocTitle: dictOf(root.ViewerPreferences).DisplayDocTitle === true,
    pages,
    fonts: Array.from(fontInfos.values()),
    destinations,
    outline,
    structure,
    ids,
    unmarkedTexts
  };
}
function flattenElements(elements, depth = 0) {
  return elements.flatMap((element) => [
    { element, depth },
    ...flattenElements(element.children, depth + 1)
  ]);
}
function pageText(page) {
  return page.texts.map((item) => item.text).join("");
}

// src/testing/images.ts
var crcTable = null;
function crc32(bytes) {
  if (crcTable === null) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n += 1) {
      let c = n;
      for (let k = 0; k < 8; k += 1) {
        c = c & 1 ? 3988292384 ^ c >>> 1 : c >>> 1;
      }
      crcTable[n] = c >>> 0;
    }
  }
  let crc = 4294967295;
  for (const byte of bytes) {
    crc = crcTable[(crc ^ byte) & 255] ^ crc >>> 8;
  }
  return (crc ^ 4294967295) >>> 0;
}
async function deflate(data) {
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(data);
      controller.close();
    }
  }).pipeThrough(new CompressionStream("deflate"));
  const reader = stream.getReader();
  const chunks = [];
  let length = 0;
  for (let read = await reader.read(); !read.done; read = await reader.read()) {
    chunks.push(read.value);
    length += read.value.length;
  }
  const out = new Uint8Array(length);
  let offset = 0;
  for (const chunk2 of chunks) {
    out.set(chunk2, offset);
    offset += chunk2.length;
  }
  return out;
}
function concat(parts) {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}
function chunk(type, data) {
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
async function makePNG(width, height, options = {}) {
  const color = options.color ?? "rgb";
  const channels = { gray: 1, rgb: 3, rgba: 4 }[color];
  const pixel = options.pixel ?? ((x, y) => [
    Math.round(255 * x / Math.max(1, width - 1)),
    Math.round(255 * y / Math.max(1, height - 1)),
    160,
    x < width / 2 ? 255 : 128
  ]);
  const stride = width * channels + 1;
  const raw = new Uint8Array(stride * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * stride] = options.filter ?? 0;
    for (let x = 0; x < width; x += 1) {
      const values = pixel(x, y);
      for (let c = 0; c < channels; c += 1) {
        raw[y * stride + 1 + x * channels + c] = color === "gray" ? values[0] : values[c];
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
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    chunk("IDAT", await deflate(raw)),
    chunk("IEND", new Uint8Array(0))
  ]);
}
var DC_BITS = [0, 1, 5, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0];
var DC_VALUES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
var AC_BITS = [0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
var AC_VALUES = [0];
function huffmanCodes(bits, values) {
  const codes = /* @__PURE__ */ new Map();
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
var BitWriter = class {
  bytes = [];
  #value = 0;
  #count = 0;
  write(code, length) {
    for (let i = length - 1; i >= 0; i -= 1) {
      this.#value = this.#value << 1 | code >> i & 1;
      this.#count += 1;
      if (this.#count === 8) {
        this.bytes.push(this.#value);
        if (this.#value === 255) {
          this.bytes.push(0);
        }
        this.#value = 0;
        this.#count = 0;
      }
    }
  }
  flush() {
    while (this.#count !== 0) {
      this.write(1, 1);
    }
  }
};
function segment(marker, data) {
  const length = data.length + 2;
  return [255, marker, length >> 8, length & 255, ...data];
}
function makeJPEG(width, height, shade = (column, row) => (column + row) % 2 === 0 ? 60 : 200) {
  const dc = huffmanCodes(DC_BITS, DC_VALUES);
  const ac = huffmanCodes(AC_BITS, AC_VALUES);
  const out = new BitWriter();
  const columns = Math.ceil(width / 8);
  const rows = Math.ceil(height / 8);
  let previous = 0;
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const value = Math.max(0, Math.min(255, Math.round(shade(column, row)))) - 128;
      const diff = value - previous;
      previous = value;
      const magnitude = Math.abs(diff);
      const size = magnitude === 0 ? 0 : 32 - Math.clz32(magnitude);
      const [code, length] = dc.get(size);
      out.write(code, length);
      if (size > 0) {
        out.write(diff >= 0 ? diff : diff - 1 & (1 << size) - 1, size);
      }
      const [end, endLength] = ac.get(0);
      out.write(end, endLength);
    }
  }
  out.flush();
  const bytes = [
    255,
    216,
    ...segment(219, [0, ...new Array(64).fill(8)]),
    ...segment(192, [8, height >> 8, height & 255, width >> 8, width & 255, 1, 1, 17, 0]),
    ...segment(196, [0, ...DC_BITS, ...DC_VALUES]),
    ...segment(196, [16, ...AC_BITS, ...AC_VALUES]),
    ...segment(218, [1, 1, 0, 0, 63, 0]),
    ...out.bytes,
    255,
    217
  ];
  return new Uint8Array(bytes);
}
function dataUrl(bytes, type) {
  let text = "";
  for (const byte of bytes) {
    text += String.fromCharCode(byte);
  }
  return `data:${type};base64,${btoa(text)}`;
}
function withChunk(png, type, data) {
  return concat([png.subarray(0, 33), chunk(type, data), png.subarray(33)]);
}
function withSegment(jpeg, marker, data) {
  return new Uint8Array([...jpeg.subarray(0, 2), ...segment(marker, data), ...jpeg.subarray(2)]);
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  PDFName,
  PDFRef,
  PDFStream,
  PDFString,
  dataUrl,
  flattenElements,
  makeJPEG,
  makePNG,
  pageText,
  readPDF,
  withChunk,
  withSegment
});
//# sourceMappingURL=testing.cjs.map