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

// src/html/index.ts
var html_exports = {};
__export(html_exports, {
  readHTML: () => readHTML
});
module.exports = __toCommonJS(html_exports);

// src/html/readHTML.ts
var import_parse5 = require("parse5");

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

// src/fonts.ts
var STANDARD_CODE_FAMILY = "Courier";
var STANDARD_FACES = [
  ["Helvetica", "Helvetica", false, false],
  ["Helvetica", "Helvetica-Bold", true, false],
  ["Helvetica", "Helvetica-Oblique", false, true],
  ["Helvetica", "Helvetica-BoldOblique", true, true],
  ["Courier", "Courier", false, false],
  ["Courier", "Courier-Bold", true, false],
  ["Courier", "Courier-Oblique", false, true],
  ["Courier", "Courier-BoldOblique", true, true]
].map(([family, standard, bold, italic]) => ({
  family,
  bold,
  italic,
  standard,
  data: null
}));

// src/numbering.ts
var ROMAN = [
  [1e3, "m"],
  [900, "cm"],
  [500, "d"],
  [400, "cd"],
  [100, "c"],
  [90, "xc"],
  [50, "l"],
  [40, "xl"],
  [10, "x"],
  [9, "ix"],
  [5, "v"],
  [4, "iv"],
  [1, "i"]
];
function counterText(value, numbering) {
  const lower = numbering === "LowerAlpha" || numbering === "LowerRoman";
  let text = "";
  if ((numbering === "LowerRoman" || numbering === "UpperRoman") && value >= 1 && value <= 3999) {
    let rest = value;
    for (const [amount, letters] of ROMAN) {
      while (rest >= amount) {
        text += letters;
        rest -= amount;
      }
    }
  } else if ((numbering === "LowerAlpha" || numbering === "UpperAlpha") && value >= 1) {
    for (let rest = value; rest > 0; rest = Math.floor((rest - 1) / 26)) {
      text = String.fromCharCode(97 + (rest - 1) % 26) + text;
    }
  } else {
    return String(value);
  }
  return lower ? text : text.toUpperCase();
}

// src/document.ts
var TEXT_SIZE = 11;
var HEADING_SIZES = [24, 18, 15, 13, 11, 11];
var SMALL_SCALE = 10 / 11;
var BLOCK_SPACE = 8;
var PLAIN = {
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
var CODE_RUN = { ...PLAIN, family: STANDARD_CODE_FAMILY };
var NO_BOX = {
  spaceBefore: 0,
  spaceAfter: 0,
  indent: 0,
  padding: 0,
  inset: 0,
  bar: null,
  barWidth: 0,
  fill: null,
  border: null
};
var BOXES = {
  quote: {
    ...NO_BOX,
    spaceBefore: BLOCK_SPACE,
    spaceAfter: BLOCK_SPACE,
    inset: 15,
    bar: "#C8C8C8",
    barWidth: 3
  },
  box: {
    ...NO_BOX,
    spaceBefore: BLOCK_SPACE,
    spaceAfter: BLOCK_SPACE,
    padding: 8,
    fill: "#F4F4F4",
    border: "#DDDDDD"
  },
  group: NO_BOX,
  code: {
    ...NO_BOX,
    spaceBefore: BLOCK_SPACE,
    spaceAfter: BLOCK_SPACE,
    padding: 8,
    fill: "#F4F4F4"
  }
};

// src/html/css.ts
var MAX_STYLE = 1e4;
function declarations(text) {
  const found = /* @__PURE__ */ new Map();
  if (text === void 0 || text.length > MAX_STYLE) {
    return found;
  }
  let start = 0;
  let depth = 0;
  let quote = "";
  for (let index = 0; index <= text.length; index += 1) {
    const char = index === text.length ? ";" : text[index];
    if (quote !== "") {
      if (char === "\\") {
        index += 1;
      } else if (char === quote) {
        quote = "";
      }
    } else if (char === '"' || char === "'") {
      quote = char;
    } else if (char === "(") {
      depth += 1;
    } else if (char === ")") {
      depth = Math.max(0, depth - 1);
    } else if (char === ";" && (depth === 0 || index === text.length)) {
      const declaration = text.slice(start, index);
      const colon = declaration.indexOf(":");
      if (colon > 0) {
        const name = declaration.slice(0, colon).trim().toLowerCase();
        const value = declaration.slice(colon + 1).replace(/!\s*important\s*$/i, "").trim();
        if (name !== "" && value !== "") {
          found.set(name, value);
        }
      }
      start = index + 1;
    }
  }
  return found;
}
var NAMED = new Map(
  "aliceblue:F0F8FF antiquewhite:FAEBD7 aqua:00FFFF aquamarine:7FFFD4 azure:F0FFFF beige:F5F5DC bisque:FFE4C4 black:000000 blanchedalmond:FFEBCD blue:0000FF blueviolet:8A2BE2 brown:A52A2A burlywood:DEB887 cadetblue:5F9EA0 chartreuse:7FFF00 chocolate:D2691E coral:FF7F50 cornflowerblue:6495ED cornsilk:FFF8DC crimson:DC143C cyan:00FFFF darkblue:00008B darkcyan:008B8B darkgoldenrod:B8860B darkgray:A9A9A9 darkgreen:006400 darkgrey:A9A9A9 darkkhaki:BDB76B darkmagenta:8B008B darkolivegreen:556B2F darkorange:FF8C00 darkorchid:9932CC darkred:8B0000 darksalmon:E9967A darkseagreen:8FBC8F darkslateblue:483D8B darkslategray:2F4F4F darkslategrey:2F4F4F darkturquoise:00CED1 darkviolet:9400D3 deeppink:FF1493 deepskyblue:00BFFF dimgray:696969 dimgrey:696969 dodgerblue:1E90FF firebrick:B22222 floralwhite:FFFAF0 forestgreen:228B22 fuchsia:FF00FF gainsboro:DCDCDC ghostwhite:F8F8FF gold:FFD700 goldenrod:DAA520 gray:808080 green:008000 greenyellow:ADFF2F grey:808080 honeydew:F0FFF0 hotpink:FF69B4 indianred:CD5C5C indigo:4B0082 ivory:FFFFF0 khaki:F0E68C lavender:E6E6FA lavenderblush:FFF0F5 lawngreen:7CFC00 lemonchiffon:FFFACD lightblue:ADD8E6 lightcoral:F08080 lightcyan:E0FFFF lightgoldenrodyellow:FAFAD2 lightgray:D3D3D3 lightgreen:90EE90 lightgrey:D3D3D3 lightpink:FFB6C1 lightsalmon:FFA07A lightseagreen:20B2AA lightskyblue:87CEFA lightslategray:778899 lightslategrey:778899 lightsteelblue:B0C4DE lightyellow:FFFFE0 lime:00FF00 limegreen:32CD32 linen:FAF0E6 magenta:FF00FF maroon:800000 mediumaquamarine:66CDAA mediumblue:0000CD mediumorchid:BA55D3 mediumpurple:9370DB mediumseagreen:3CB371 mediumslateblue:7B68EE mediumspringgreen:00FA9A mediumturquoise:48D1CC mediumvioletred:C71585 midnightblue:191970 mintcream:F5FFFA mistyrose:FFE4E1 moccasin:FFE4B5 navajowhite:FFDEAD navy:000080 oldlace:FDF5E6 olive:808000 olivedrab:6B8E23 orange:FFA500 orangered:FF4500 orchid:DA70D6 palegoldenrod:EEE8AA palegreen:98FB98 paleturquoise:AFEEEE palevioletred:DB7093 papayawhip:FFEFD5 peachpuff:FFDAB9 peru:CD853F pink:FFC0CB plum:DDA0DD powderblue:B0E0E6 purple:800080 rebeccapurple:663399 red:FF0000 rosybrown:BC8F8F royalblue:4169E1 saddlebrown:8B4513 salmon:FA8072 sandybrown:F4A460 seagreen:2E8B57 seashell:FFF5EE sienna:A0522D silver:C0C0C0 skyblue:87CEEB slateblue:6A5ACD slategray:708090 slategrey:708090 snow:FFFAFA springgreen:00FF7F steelblue:4682B4 tan:D2B48C teal:008080 thistle:D8BFD8 tomato:FF6347 turquoise:40E0D0 violet:EE82EE wheat:F5DEB3 white:FFFFFF whitesmoke:F5F5F5 yellow:FFFF00 yellowgreen:9ACD32 ".trim().split(" ").map((item) => [item.slice(0, item.indexOf(":")), `#${item.slice(-6)}`])
);
var HEX = /^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i;
var FUNCTION = /^(rgba?|hsla?)\(([^()]*)\)$/i;
function hex(value) {
  return Math.round(Math.min(255, Math.max(0, value))).toString(16).padStart(2, "0").toUpperCase();
}
function onWhite(red, green, blue, alpha) {
  if (!(alpha > 0)) {
    return null;
  }
  const part = Math.min(1, alpha);
  const mix = (channel2) => channel2 * part + 255 * (1 - part);
  return `#${hex(mix(red))}${hex(mix(green))}${hex(mix(blue))}`;
}
function channel(text, whole) {
  const value = Number.parseFloat(text);
  return text.endsWith("%") ? value / 100 * whole : value;
}
function hueToChannel(p, q, turn) {
  const t = turn < 0 ? turn + 1 : turn > 1 ? turn - 1 : turn;
  if (t < 1 / 6) {
    return p + (q - p) * 6 * t;
  }
  if (t < 1 / 2) {
    return q;
  }
  return t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p;
}
function colorOf(text) {
  if (text === void 0) {
    return void 0;
  }
  const value = text.trim().toLowerCase();
  if (value === "transparent") {
    return null;
  }
  const named = NAMED.get(value);
  if (named !== void 0) {
    return named;
  }
  if (HEX.test(value)) {
    const digits = value.length < 6 ? value.slice(1).replace(/./g, "$&$&") : value.slice(1);
    const part = (place) => Number.parseInt(digits.slice(place, place + 2), 16);
    return onWhite(part(0), part(2), part(4), digits.length === 8 ? part(6) / 255 : 1);
  }
  const call = FUNCTION.exec(value);
  if (call === null) {
    return void 0;
  }
  const parts = call[2].split(/[\s,/]+/).filter((part) => part !== "");
  if (parts.length < 3 || parts.length > 4) {
    return void 0;
  }
  const alpha = parts.length === 4 ? channel(parts[3], 1) : 1;
  let red;
  let green;
  let blue;
  if (call[1].startsWith("rgb")) {
    red = channel(parts[0], 255);
    green = channel(parts[1], 255);
    blue = channel(parts[2], 255);
  } else {
    const hue = (Number.parseFloat(parts[0]) % 360 + 360) % 360 / 360;
    const saturation = Math.min(1, Math.max(0, channel(parts[1], 1)));
    const lightness = Math.min(1, Math.max(0, channel(parts[2], 1)));
    const q = lightness < 0.5 ? lightness * (1 + saturation) : lightness + saturation - lightness * saturation;
    const p = 2 * lightness - q;
    red = hueToChannel(p, q, hue + 1 / 3) * 255;
    green = hueToChannel(p, q, hue) * 255;
    blue = hueToChannel(p, q, hue - 1 / 3) * 255;
  }
  if (![red, green, blue, alpha].every(Number.isFinite)) {
    return void 0;
  }
  return onWhite(red, green, blue, alpha);
}
var NUMBER = /^([+-]?(?:\d+\.?\d*|\.\d+))([a-z%]*)$/i;
var UNITS = /* @__PURE__ */ new Map([
  ["pt", 1],
  ["px", 0.75],
  ["in", 72],
  ["cm", 72 / 2.54],
  ["mm", 72 / 25.4],
  ["pc", 12],
  ["q", 72 / 101.6]
]);
function numberOf(text) {
  const match = text === void 0 ? null : NUMBER.exec(text.trim());
  if (match === null) {
    return null;
  }
  const value = Number.parseFloat(match[1]);
  return Number.isFinite(value) ? { value, unit: match[2].toLowerCase() } : null;
}
function lengthOf(text, em, root) {
  const number = numberOf(text);
  if (number === null) {
    return void 0;
  }
  const { value, unit } = number;
  if (unit === "") {
    return value === 0 ? 0 : void 0;
  }
  if (unit === "em") {
    return value * em;
  }
  if (unit === "rem") {
    return value * root;
  }
  if (unit === "ex" || unit === "ch") {
    return value * em * 0.5;
  }
  const points = UNITS.get(unit);
  return points === void 0 ? void 0 : value * points;
}

// src/html/readHTML.ts
function attribute(node, name) {
  const attrs = node.attrs;
  if (attrs !== void 0) {
    for (let index = 0; index < attrs.length; index += 1) {
      if (attrs[index].name === name) {
        return attrs[index].value;
      }
    }
  }
  return void 0;
}
function children(node) {
  return node.childNodes ?? [];
}
function isElement(node, tagName) {
  return node.tagName === tagName;
}
var MAX_ELEMENT_DEPTH = 400;
var MAX_NEST = 100;
var MAX_CELLS = 1e3;
var MAX_SPAN = 1e3;
var MAX_LENGTH = 14400;
var MAX_NAME = 200;
var MAX_URL = 2048;
var MAX_ALT = 2e3;
var MAX_ADDRESS = 3e7;
var MAX_COUNTER = 1e9;
var POINTS_PER_PIXEL = 0.75;
var DESCRIPTION_INDENT = 30;
var WHITE_SPACE = /[\t\n\f\r ]+/g;
var ONLY_WHITE_SPACE = /^[\t\n\f\r ]*$/;
var LANGUAGE = /^[a-z]{1,8}(?:-[\da-z]{1,8})*$/i;
var LINK_PROTOCOLS = /* @__PURE__ */ new Set(["http:", "https:", "mailto:", "tel:"]);
var SILENT = /* @__PURE__ */ new Set([
  "area",
  "base",
  "col",
  "colgroup",
  "datalist",
  "head",
  "link",
  "meta",
  "param",
  "rp",
  "script",
  "source",
  "template",
  "title",
  "track",
  "wbr"
]);
var SKIPPED = /* @__PURE__ */ new Set([
  "audio",
  "canvas",
  "embed",
  "iframe",
  "input",
  "map",
  "math",
  "meter",
  "object",
  "progress",
  "select",
  "style",
  "svg",
  "textarea",
  "video"
]);
var BLOCKS = /* @__PURE__ */ new Set([
  "address",
  "article",
  "aside",
  "body",
  "center",
  "dd",
  "details",
  "dialog",
  "div",
  "dl",
  "dt",
  "fieldset",
  "figcaption",
  "footer",
  "form",
  "header",
  "hgroup",
  "html",
  "legend",
  "li",
  "main",
  "nav",
  "optgroup",
  "option",
  "p",
  "search",
  "section",
  "summary",
  "tbody",
  "td",
  "tfoot",
  "th",
  "thead",
  "tr"
]);
var SIZE_KEYWORDS = /* @__PURE__ */ new Map([
  ["xx-small", 0.6],
  ["x-small", 0.75],
  ["small", 8 / 9],
  ["medium", 1],
  ["large", 1.2],
  ["x-large", 1.5],
  ["xx-large", 2],
  ["xxx-large", 3]
]);
var ALIGNS = /* @__PURE__ */ new Set(["left", "center", "right", "justify", "start", "end"]);
function flowOf(nest, figure, align) {
  return {
    blocks: [],
    parts: [],
    look: null,
    trim: true,
    kind: "paragraph",
    space: null,
    keep: false,
    align,
    nest,
    figure,
    lastRun: null,
    lastLook: null,
    open: null,
    broke: false
  };
}
function runOf(text, look) {
  const run = { text };
  if (look.bold !== void 0) {
    run.bold = look.bold;
  }
  if (look.italic !== void 0) {
    run.italic = look.italic;
  }
  if (look.underline !== void 0) {
    run.underline = look.underline;
  }
  if (look.strike !== void 0) {
    run.strike = look.strike;
  }
  if (look.code) {
    run.code = true;
  }
  if (look.color !== void 0) {
    run.color = look.color;
  }
  if (look.highlight !== void 0) {
    run.highlight = look.highlight;
  }
  if (look.size !== void 0) {
    run.size = look.size;
  }
  if (look.verticalAlign !== void 0) {
    run.verticalAlign = look.verticalAlign;
  }
  if (look.lang !== void 0) {
    run.lang = look.lang;
  }
  return run;
}
function push(flow, part, look) {
  flow.look ??= look;
  const target = look.link;
  if (target === null) {
    flow.parts.push(part);
    flow.open = null;
    return;
  }
  if (flow.open === null || flow.open.target !== target) {
    const link = { kind: "link", content: [] };
    if (target.url !== null) {
      link.url = target.url;
    }
    if (target.anchor !== null) {
      link.anchor = target.anchor;
    }
    if (target.title !== null) {
      link.title = target.title;
    }
    flow.parts.push(link);
    flow.open = { target, link };
  }
  flow.open.link.content.push(part);
}
function addText(flow, value, look) {
  let text = value;
  if (!look.pre) {
    text = text.replace(WHITE_SPACE, " ");
    if (flow.trim && text.startsWith(" ")) {
      text = text.slice(1);
    }
  }
  if (text === "") {
    return;
  }
  flow.trim = !look.pre && text.endsWith(" ");
  if (flow.lastRun !== null && flow.lastLook === look) {
    flow.lastRun.text += text;
    return;
  }
  const run = runOf(text, look);
  push(flow, run, look);
  flow.lastRun = run;
  flow.lastLook = look;
}
function lastList(flow) {
  const last = flow.parts.at(-1);
  return last !== void 0 && "content" in last && last.kind === "link" ? last.content : flow.parts;
}
function trimEnd(flow) {
  const run = flow.lastRun;
  if (run === null || flow.lastLook === null || flow.lastLook.pre || !run.text.endsWith(" ")) {
    return;
  }
  run.text = run.text.slice(0, -1);
  if (run.text === "") {
    const list2 = lastList(flow);
    if (list2.at(-1) === run) {
      list2.pop();
      if (list2 !== flow.parts && list2.length === 0) {
        flow.parts.pop();
        flow.open = null;
      }
    }
    flow.lastRun = null;
    flow.lastLook = null;
  }
}
function addBreak(flow, look) {
  trimEnd(flow);
  push(flow, { kind: "break" }, look);
  flow.trim = true;
  flow.lastRun = null;
  flow.lastLook = null;
}
function runsOf(parts) {
  const runs = [];
  for (const part of parts) {
    if ("content" in part && part.kind === "link") {
      for (const item of part.content) {
        if ("text" in item) {
          runs.push(item);
        }
      }
    } else if ("text" in part) {
      runs.push(part);
    }
  }
  return runs;
}
function isPlain(part) {
  if (!("text" in part)) {
    return false;
  }
  for (const key in part) {
    if (key !== "text") {
      return false;
    }
  }
  return true;
}
function contentOf(parts) {
  const content = parts.map((part) => {
    if (isPlain(part)) {
      return part.text;
    }
    if ("content" in part && part.kind === "link") {
      const inner = part.content.map((item) => isPlain(item) ? item.text : item);
      return {
        ...part,
        content: inner.length === 1 && typeof inner[0] === "string" ? inner[0] : inner
      };
    }
    return part;
  });
  return content.length === 1 && typeof content[0] === "string" ? content[0] : content;
}
function flush(flow, context) {
  trimEnd(flow);
  const last = flow.parts.at(-1);
  if (last !== void 0 && "content" in last && last.kind === "link") {
    if (last.content.at(-1)?.kind === "break") {
      last.content.pop();
      flow.broke = true;
    }
    if (last.content.length === 0) {
      flow.parts.pop();
    }
  } else if (last !== void 0 && "kind" in last && last.kind === "break") {
    flow.parts.pop();
    flow.broke = true;
  }
  const parts = flow.parts;
  const look = flow.look;
  const broke = flow.broke;
  flow.parts = [];
  flow.look = null;
  flow.trim = true;
  flow.lastRun = null;
  flow.lastLook = null;
  flow.open = null;
  flow.broke = false;
  if (parts.every((part) => "kind" in part && part.kind === "anchor")) {
    for (const part of parts) {
      context.anchors.push(part.name);
    }
    if (!broke || look === null) {
      return;
    }
  }
  if (look === null) {
    return;
  }
  const style = {};
  if (look.align !== void 0 && look.align !== flow.align) {
    style.align = look.align;
  }
  if (look.direction !== context.direction) {
    style.direction = look.direction;
  }
  if (look.lineHeight !== void 0) {
    style.lineHeight = look.lineHeight;
  }
  if (look.indent > 0) {
    style.indent = Math.min(look.indent, MAX_LENGTH);
  }
  if (flow.space?.before !== void 0) {
    style.spaceBefore = flow.space.before;
  }
  if (flow.space?.after !== void 0) {
    style.spaceAfter = flow.space.after;
  }
  if (flow.keep) {
    style.keepWithNext = true;
  }
  const runs = runsOf(parts);
  const size = runs[0]?.size;
  if (size !== void 0 && size !== null && runs.every((run) => run.size === size)) {
    style.size = size;
    for (const run of runs) {
      delete run.size;
    }
  }
  const anchors = context.anchors.splice(0);
  const lang = look.blockLang !== context.lang ? look.blockLang : void 0;
  const content = contentOf(parts);
  let styled = false;
  for (const key in style) {
    styled = key !== "";
  }
  const kind = flow.kind;
  if (kind === "paragraph" && !styled && anchors.length === 0 && lang === void 0) {
    flow.blocks.push(typeof content === "string" ? content : { kind, content });
    return;
  }
  const block = typeof kind === "number" ? { kind: "heading", level: kind, content } : { kind, content };
  if (styled) {
    block.style = style;
  }
  if (anchors.length > 0) {
    block.anchors = anchors;
  }
  if (lang !== void 0) {
    block.lang = lang;
  }
  flow.blocks.push(block);
}
function languageOf(value) {
  return value !== void 0 && value.length <= 35 && LANGUAGE.test(value) ? value : void 0;
}
function alignOf(value) {
  const name = value?.trim().toLowerCase();
  return name !== void 0 && ALIGNS.has(name) ? name : void 0;
}
function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}
function fontSizeOf(value, parent) {
  const name = value.trim().toLowerCase();
  const keyword = SIZE_KEYWORDS.get(name);
  let size;
  if (keyword !== void 0) {
    size = TEXT_SIZE * keyword;
  } else if (name === "smaller") {
    size = parent / 1.2;
  } else if (name === "larger") {
    size = parent * 1.2;
  } else if (name.endsWith("%")) {
    const percent = numberOf(name);
    size = percent === null ? void 0 : parent * percent.value / 100;
  } else {
    size = lengthOf(name, parent, TEXT_SIZE);
  }
  return size === void 0 || !(size > 0) ? void 0 : clamp(size, 1, 1e3);
}
function lookColor(value) {
  return colorOf(value) ?? void 0;
}
function lookOf(node, tagName, css, look, block) {
  let next = null;
  const edit = () => {
    next ??= { ...look };
    return next;
  };
  const parentSize = look.size ?? look.base;
  switch (tagName) {
    case "b":
    case "strong":
      edit().bold = true;
      break;
    case "i":
    case "em":
    case "cite":
    case "var":
    case "dfn":
    case "address":
      edit().italic = true;
      break;
    case "u":
    case "ins":
      edit().underline = true;
      break;
    case "s":
    case "strike":
    case "del":
      edit().strike = true;
      break;
    case "code":
    case "kbd":
    case "samp":
    case "tt":
      if (!look.inCode) {
        edit().code = true;
      }
      break;
    case "sup":
      edit().verticalAlign = "superscript";
      break;
    case "sub":
      edit().verticalAlign = "subscript";
      break;
    case "mark":
      edit().highlight = "#FFFF00";
      break;
    case "small":
      edit().size = clamp(parentSize / 1.2, 1, 1e3);
      break;
    case "big":
      edit().size = clamp(parentSize * 1.2, 1, 1e3);
      break;
    case "center":
      edit().align = "center";
      break;
    case "font": {
      const color2 = lookColor(attribute(node, "color"));
      if (color2 !== void 0) {
        edit().color = color2;
      }
      break;
    }
    case "th":
      if (look.bold === void 0) {
        edit().bold = true;
      }
      break;
    case "h1":
    case "h2":
    case "h3":
    case "h4":
    case "h5":
    case "h6": {
      const size = HEADING_SIZES[Number(tagName[1]) - 1];
      if (look.size !== void 0) {
        edit().size = clamp(look.size * size / TEXT_SIZE, 1, 1e3);
      }
      edit().base = size;
      break;
    }
    default:
  }
  const weight = css.get("font-weight")?.toLowerCase();
  if (weight !== void 0) {
    if (weight === "bold" || weight === "bolder") {
      edit().bold = true;
    } else if (weight === "normal" || weight === "lighter") {
      edit().bold = false;
    } else if (/^\d+$/.test(weight)) {
      edit().bold = Number(weight) >= 600;
    }
  }
  const fontStyle = css.get("font-style")?.toLowerCase();
  if (fontStyle !== void 0) {
    if (fontStyle === "italic" || fontStyle.startsWith("oblique")) {
      edit().italic = true;
    } else if (fontStyle === "normal") {
      edit().italic = false;
    }
  }
  const decoration = (css.get("text-decoration-line") ?? css.get("text-decoration"))?.toLowerCase();
  if (decoration !== void 0) {
    const words = decoration.split(/\s+/);
    if (words.includes("none")) {
      edit().underline = false;
      edit().strike = false;
    }
    if (words.includes("underline")) {
      edit().underline = true;
    }
    if (words.includes("line-through")) {
      edit().strike = true;
    }
  }
  const color = lookColor(css.get("color"));
  if (color !== void 0) {
    edit().color = color;
  }
  const fontSize = css.get("font-size");
  if (fontSize !== void 0) {
    const size = fontSizeOf(fontSize, parentSize);
    if (size !== void 0) {
      edit().size = size;
    }
  }
  const whiteSpace = css.get("white-space")?.toLowerCase();
  if (whiteSpace !== void 0) {
    edit().pre = whiteSpace === "pre" || whiteSpace === "pre-wrap" || whiteSpace === "break-spaces";
  }
  const language = languageOf(attribute(node, "lang"));
  if (block) {
    if (language !== void 0) {
      edit().blockLang = language;
      edit().lang = void 0;
    }
    const align = alignOf(css.get("text-align")) ?? alignOf(attribute(node, "align"));
    if (align !== void 0) {
      edit().align = align;
    }
    const direction = (css.get("direction") ?? attribute(node, "dir"))?.trim().toLowerCase();
    if (direction === "ltr" || direction === "rtl") {
      edit().direction = direction;
    }
    const lineHeight = css.get("line-height")?.toLowerCase();
    if (lineHeight !== void 0) {
      const number = numberOf(lineHeight);
      const em = next === null ? parentSize : next.size ?? next.base;
      let factor;
      if (lineHeight === "normal") {
        edit().lineHeight = void 0;
      } else if (number !== null && number.unit === "") {
        factor = number.value;
      } else if (number !== null && number.unit === "%") {
        factor = number.value / 100;
      } else {
        const length = lengthOf(lineHeight, em, TEXT_SIZE);
        factor = length === void 0 ? void 0 : length / em;
      }
      if (factor !== void 0 && factor > 0) {
        edit().lineHeight = clamp(factor, 0.5, 10);
      }
    }
    const margin = lengthOf(
      css.get("margin-left") ?? css.get("padding-left"),
      parentSize,
      TEXT_SIZE
    );
    if (margin !== void 0 && margin > 0) {
      edit().indent = Math.min(look.indent + margin, MAX_LENGTH);
    }
  } else {
    if (language !== void 0 && language !== look.blockLang) {
      edit().lang = language;
    }
    const highlight = colorOf(css.get("background-color") ?? css.get("background"));
    if (highlight !== void 0 && highlight !== null) {
      edit().highlight = highlight;
    }
    const vertical = css.get("vertical-align")?.toLowerCase();
    if (vertical === "super") {
      edit().verticalAlign = "superscript";
    } else if (vertical === "sub") {
      edit().verticalAlign = "subscript";
    } else if (vertical === "baseline") {
      edit().verticalAlign = void 0;
    }
  }
  return next ?? look;
}
function textOf(node) {
  let text = "";
  const stack = [node];
  while (stack.length > 0) {
    const item = stack.pop();
    if (item.nodeName === "#text") {
      text += item.value ?? "";
    } else if (item.tagName === void 0 || !(SILENT.has(item.tagName) || SKIPPED.has(item.tagName))) {
      const list2 = children(item);
      for (let index = list2.length - 1; index >= 0; index -= 1) {
        stack.push(list2[index]);
      }
    }
  }
  return text;
}
function isBreak(value) {
  const name = value?.trim().toLowerCase();
  return name === "page" || name === "always" || name === "left" || name === "right";
}
function sizeOf(value, look) {
  const number = numberOf(value);
  if (number === null) {
    return void 0;
  }
  const length = number.unit === "" ? number.value * POINTS_PER_PIXEL : lengthOf(value, look.size ?? look.base, TEXT_SIZE);
  return length === void 0 || !(length > 0) ? void 0 : Math.min(length, MAX_LENGTH);
}
function linkOf(node, context) {
  const href = attribute(node, "href")?.trim();
  if (href === void 0 || href === "") {
    return null;
  }
  const given = attribute(node, "title")?.trim();
  const title = given === void 0 || given === "" ? null : given.slice(0, MAX_ALT);
  if (href.startsWith("#")) {
    const name = idOf(href.slice(1));
    return name !== void 0 && context.ids.has(name) ? { url: null, anchor: name, title } : null;
  }
  let url;
  let text = href;
  try {
    url = new URL(href);
  } catch {
    try {
      url = new URL(href, context.baseURL);
      text = url.href;
    } catch {
      return null;
    }
  }
  return LINK_PROTOCOLS.has(url.protocol) && text.length <= MAX_URL ? { url: text, anchor: null, title } : null;
}
function idOf(value) {
  if (value === void 0 || value === "") {
    return void 0;
  }
  let name = value;
  try {
    name = decodeURIComponent(value);
  } catch {
  }
  return name.length <= MAX_NAME ? name : void 0;
}
function image(node, flow, look, css, context) {
  let src = attribute(node, "src")?.trim();
  if (src !== void 0 && src !== "" && context.baseURL !== void 0 && !src.startsWith("data:")) {
    try {
      src = new URL(src, context.baseURL).href;
    } catch {
    }
  }
  if (src === void 0 || src === "" || src.length > MAX_ADDRESS) {
    context.skip("img");
    return;
  }
  flush(flow, context);
  const block = { kind: "image", src };
  const alt = attribute(node, "alt")?.trim();
  if (alt !== void 0) {
    block.alt = alt.slice(0, MAX_ALT);
  }
  const width = css.get("width") ?? attribute(node, "width");
  const percent = numberOf(width);
  if (percent !== null && percent.unit === "%") {
    if (percent.value > 0) {
      block.width = `${clamp(percent.value, 0, 100)}%`;
    }
  } else {
    const points = sizeOf(width, look);
    if (points !== void 0) {
      block.width = points;
    }
  }
  const height = sizeOf(css.get("height") ?? attribute(node, "height"), look);
  if (height !== void 0) {
    block.height = height;
  }
  if (look.align === "center") {
    block.align = "center";
  } else if (look.align === "right" || look.align === "end" && look.direction === "ltr") {
    block.align = "right";
  } else if (look.align === "left" || look.align === "end" && look.direction === "rtl") {
    block.align = "left";
  }
  flow.blocks.push(block);
}
function integerOf(value) {
  if (value === void 0 || !/^\s*[+-]?\d+/.test(value)) {
    return void 0;
  }
  const number = Number.parseInt(value, 10);
  return Number.isFinite(number) ? clamp(number, -MAX_COUNTER, MAX_COUNTER) : void 0;
}
var LIST_TYPES = /* @__PURE__ */ new Map([
  ["1", "Decimal"],
  ["a", "LowerAlpha"],
  ["A", "UpperAlpha"],
  ["i", "LowerRoman"],
  ["I", "UpperRoman"],
  ["decimal", "Decimal"],
  ["lower-alpha", "LowerAlpha"],
  ["lower-latin", "LowerAlpha"],
  ["upper-alpha", "UpperAlpha"],
  ["upper-latin", "UpperAlpha"],
  ["lower-roman", "LowerRoman"],
  ["upper-roman", "UpperRoman"],
  ["disc", "Disc"],
  ["circle", "Circle"],
  ["square", "Square"],
  ["none", "None"]
]);
function checkBoxOf(item) {
  let node = item;
  for (let level = 0; level < 3; level += 1) {
    const first = children(node).find(
      (child) => child.nodeName !== "#comment" && !(child.nodeName === "#text" && ONLY_WHITE_SPACE.test(child.value ?? ""))
    );
    if (first === void 0 || first.tagName === void 0) {
      return null;
    }
    if (isElement(first, "input")) {
      return attribute(first, "type")?.toLowerCase() === "checkbox" ? first : null;
    }
    if (!isElement(first, "p") && !isElement(first, "label")) {
      return null;
    }
    node = first;
  }
  return null;
}
function walkChildren(reader, node, flow, look, depth) {
  const list2 = children(node);
  for (let index = 0; index < list2.length; index += 1) {
    walk(reader, list2[index], flow, look, depth);
  }
}
function blocksOf(reader, node, flow, look, depth, options = {}) {
  const inner = flowOf(flow.nest + 1, options.figure === true, options.align);
  walkChildren(reader, node, inner, look, depth + 1);
  flush(inner, reader.context);
  return inner.blocks;
}
function list(reader, node, flow, look, depth, css) {
  const ordered = isElement(node, "ol");
  const type = LIST_TYPES.get(
    (css.get("list-style-type") ?? css.get("list-style") ?? "").trim().toLowerCase()
  ) ?? LIST_TYPES.get(attribute(node, "type")?.trim() ?? "") ?? LIST_TYPES.get(attribute(node, "type")?.trim().toLowerCase() ?? "");
  const itemLook = look.indent === 0 ? look : { ...look, indent: 0 };
  const nodes = children(node).filter(
    (child) => child.tagName !== void 0 || !ONLY_WHITE_SPACE.test(child.value ?? "")
  );
  const reversed = ordered && attribute(node, "reversed") !== void 0;
  const count = nodes.filter((child) => isElement(child, "li")).length;
  let counter = integerOf(attribute(node, "start")) ?? (reversed ? count : 1);
  const start = counter;
  let plain = !reversed;
  const items = [];
  let stray = null;
  const endStray = () => {
    if (stray !== null) {
      flush(stray, reader.context);
      if (stray.blocks.length > 0) {
        items.push({ blocks: stray.blocks, counter, checked: void 0 });
        counter += reversed ? -1 : 1;
      }
      stray = null;
    }
  };
  for (const child of nodes) {
    if (child.nodeName === "#comment") {
      continue;
    }
    if (!isElement(child, "li")) {
      stray ??= flowOf(flow.nest + 1, false, void 0);
      walk(reader, child, stray, itemLook, depth + 1);
      continue;
    }
    endStray();
    const value = ordered ? integerOf(attribute(child, "value")) : void 0;
    if (value !== void 0) {
      counter = value;
      plain = false;
    }
    const box = ordered ? null : checkBoxOf(child);
    const before = reader.box;
    reader.box = box;
    const childCSS = declarations(attribute(child, "style"));
    const blocks = blocksOf(
      reader,
      child,
      flow,
      lookOf(child, "li", childCSS, itemLook, true),
      depth
    );
    reader.box = before;
    items.push({
      blocks,
      counter,
      checked: box === null ? void 0 : attribute(box, "checked") !== void 0
    });
    counter += reversed ? -1 : 1;
  }
  endStray();
  if (items.length === 0) {
    return;
  }
  const task = !ordered && items.some((item) => item.checked !== void 0);
  let numbering = ordered ? "Decimal" : "Disc";
  if (type !== void 0 && (ordered || type === "Disc" || type === "Circle" || type === "Square" || type === "None")) {
    numbering = type;
  }
  const numbered = numbering !== "Disc" && numbering !== "Circle" && numbering !== "Square" && numbering !== "None";
  const simple = ordered && numbering === "Decimal" && plain && start >= 0;
  const result = items.map((item) => {
    let marker;
    if (task) {
      marker = item.checked === void 0 ? { kind: "disc" } : void 0;
    } else if (numbering === "None") {
      marker = { kind: "text", text: "" };
    } else if (numbered) {
      marker = simple ? void 0 : { kind: "text", text: `${counterText(item.counter, numbering)}.` };
    } else if (numbering !== "Disc") {
      marker = { kind: numbering === "Circle" ? "circle" : "square" };
    }
    if (marker !== void 0) {
      return { blocks: item.blocks, marker };
    }
    if (item.checked !== void 0) {
      return { blocks: item.blocks, checked: item.checked };
    }
    return item.blocks.length === 1 && typeof item.blocks[0] === "string" ? item.blocks[0] : item.blocks;
  });
  const block = { kind: "list", items: result };
  if (task) {
    block.listKind = "task";
  } else if (ordered || numbered) {
    block.listKind = "ordered";
    if (simple && start !== 1) {
      block.start = start;
    }
  }
  if (!task && numbering !== (block.listKind === "ordered" ? "Decimal" : "Disc")) {
    block.numbering = numbering;
  }
  if (look.direction !== reader.context.direction) {
    block.style = { direction: look.direction };
  }
  flow.blocks.push(block);
}
var VERTICAL = /* @__PURE__ */ new Set(["top", "middle", "bottom"]);
function table(reader, node, flow, look, depth, css) {
  const context = reader.context;
  const head = [];
  const body = [];
  const foot = [];
  const widths = [];
  let caption = null;
  const addColumn = (column) => {
    const width = sizeOf(
      declarations(attribute(column, "style")).get("width") ?? attribute(column, "width"),
      look
    );
    const span = clamp(integerOf(attribute(column, "span")) ?? 1, 1, MAX_CELLS);
    for (let index = 0; index < span && widths.length < MAX_CELLS; index += 1) {
      widths.push(width ?? null);
    }
  };
  const inner = look.indent === 0 ? look : { ...look, indent: 0 };
  for (const child of children(node)) {
    switch (child.tagName) {
      case "caption":
        caption ??= child;
        break;
      case "colgroup": {
        const columns = children(child).filter((item) => isElement(item, "col"));
        if (columns.length === 0) {
          addColumn(child);
        } else {
          columns.forEach(addColumn);
        }
        break;
      }
      case "col":
        addColumn(child);
        break;
      case "thead":
      case "tbody":
      case "tfoot": {
        const rows2 = child.tagName === "thead" ? head : child.tagName === "tfoot" ? foot : body;
        const sectionLook = lookOf(
          child,
          child.tagName,
          declarations(attribute(child, "style")),
          inner,
          true
        );
        for (const row of children(child)) {
          if (isElement(row, "tr")) {
            rows2.push([row, sectionLook]);
          }
        }
        break;
      }
      case "tr":
        body.push([child, inner]);
        break;
      default:
    }
  }
  const rows = [];
  const headerRows = head.length;
  for (const [row, sectionLook] of [...head, ...body, ...foot]) {
    const rowCSS = declarations(attribute(row, "style"));
    const rowLook = lookOf(row, "tr", rowCSS, sectionLook, true);
    const rowFill = colorOf(
      rowCSS.get("background-color") ?? rowCSS.get("background") ?? attribute(row, "bgcolor")
    );
    const rowVertical = (rowCSS.get("vertical-align") ?? attribute(row, "valign"))?.trim().toLowerCase();
    const cells = [];
    for (const cell of children(row)) {
      const tagName = cell.tagName;
      if (tagName !== "td" && tagName !== "th" || cells.length >= MAX_CELLS) {
        continue;
      }
      const cellCSS = declarations(attribute(cell, "style"));
      let cellLook = lookOf(cell, tagName, cellCSS, rowLook, true);
      const own = alignOf(cellCSS.get("text-align")) ?? alignOf(attribute(cell, "align"));
      if (tagName === "th" && own === void 0 && rowLook.align === void 0) {
        cellLook = { ...cellLook, align: "center" };
      }
      const blocks = blocksOf(reader, cell, flow, cellLook, depth, { align: cellLook.align });
      const result = {};
      const only = blocks.length === 1 ? blocks[0] : void 0;
      if (blocks.length === 0) {
        result.content = "";
      } else if (typeof only === "string") {
        result.content = only;
      } else if (only !== void 0 && only.kind === "paragraph" && Object.keys(only).length === 2) {
        result.content = only.content;
      } else {
        result.blocks = blocks;
      }
      const colSpan = integerOf(attribute(cell, "colspan"));
      if (colSpan !== void 0 && colSpan > 1) {
        result.colSpan = Math.min(colSpan, MAX_SPAN);
      }
      const rowSpan = integerOf(attribute(cell, "rowspan"));
      if (rowSpan !== void 0 && rowSpan > 1) {
        result.rowSpan = Math.min(rowSpan, MAX_SPAN);
      }
      const header = tagName === "th";
      if (header !== rows.length < headerRows) {
        result.header = header;
      }
      const fill = colorOf(
        cellCSS.get("background-color") ?? cellCSS.get("background") ?? attribute(cell, "bgcolor")
      ) ?? rowFill;
      if (fill !== void 0 && fill !== null) {
        result.background = fill;
      }
      const vertical = (cellCSS.get("vertical-align") ?? attribute(cell, "valign"))?.trim().toLowerCase() ?? rowVertical;
      result.verticalAlign = vertical !== void 0 && VERTICAL.has(vertical) ? vertical : "middle";
      if (cellLook.align !== void 0) {
        result.align = cellLook.align;
      }
      cells.push(result);
    }
    if (cells.length > 0) {
      rows.push(cells);
    }
  }
  if (rows.length === 0 && caption === null) {
    return;
  }
  const block = { kind: "table", rows };
  if (headerRows > 0) {
    block.headerRows = Math.min(headerRows, rows.length);
  }
  if (widths.some((width) => width !== null)) {
    block.columnWidths = widths;
  }
  if (caption !== null) {
    const captionFlow = flowOf(flow.nest + 1, true, void 0);
    captionFlow.kind = "caption";
    walkChildren(
      reader,
      caption,
      captionFlow,
      lookOf(caption, "caption", declarations(attribute(caption, "style")), inner, true),
      depth + 1
    );
    flush(captionFlow, context);
    const first = captionFlow.blocks[0];
    if (first !== void 0 && typeof first !== "string" && first.kind === "caption") {
      block.caption = first;
    }
  }
  const style = {};
  const border = integerOf(attribute(node, "border"));
  const borderStyle = (css.get("border") ?? css.get("border-style"))?.toLowerCase();
  if (border === 0 || borderStyle === "none" || borderStyle === "0") {
    style.border = null;
    style.borderWidth = 0;
  }
  const padding = sizeOf(attribute(node, "cellpadding"), look);
  if (padding !== void 0 || attribute(node, "cellpadding")?.trim() === "0") {
    style.paddingX = padding ?? 0;
    style.paddingY = padding ?? 0;
  }
  if (Object.keys(style).length > 0) {
    block.style = style;
  }
  if (look.direction !== context.direction) {
    block.direction = look.direction;
  }
  flow.blocks.push(block);
}
function walk(reader, node, flow, look, depth) {
  const context = reader.context;
  if (node.nodeName === "#text") {
    addText(flow, node.value ?? "", look);
    return;
  }
  const tagName = node.tagName;
  if (tagName === void 0 || SILENT.has(tagName) || node === reader.box) {
    return;
  }
  if (SKIPPED.has(tagName)) {
    context.skip(tagName);
    return;
  }
  if (attribute(node, "hidden") !== void 0) {
    return;
  }
  const css = declarations(attribute(node, "style"));
  const display = css.get("display")?.toLowerCase();
  if (display === "none" || css.get("visibility")?.toLowerCase() === "hidden") {
    return;
  }
  if (depth > MAX_ELEMENT_DEPTH) {
    addText(flow, textOf(node), look);
    return;
  }
  const container = tagName === "ul" || tagName === "ol" || tagName === "table" || tagName === "blockquote" || tagName === "figure" || tagName === "pre";
  const heading = /^h[1-6]$/.test(tagName);
  const block = BLOCKS.has(tagName) || heading || container || tagName === "hr" || display === "block";
  const id = idOf(attribute(node, "id") ?? (tagName === "a" ? attribute(node, "name") : void 0));
  const anchor = id !== void 0 && context.targets.has(id) && !context.anchored.has(id) ? id : void 0;
  if (anchor !== void 0) {
    context.anchored.add(anchor);
  }
  if (!block) {
    switch (tagName) {
      case "br":
        addBreak(flow, look);
        return;
      case "img":
        image(node, flow, look, css, context);
        return;
      case "picture": {
        const inner = children(node).find((child) => isElement(child, "img"));
        if (inner !== void 0) {
          walk(reader, inner, flow, look, depth + 1);
        }
        return;
      }
      default:
    }
    let next2 = lookOf(node, tagName, css, look, false);
    if (tagName === "a") {
      const target = linkOf(node, context);
      if (target !== null) {
        next2 = { ...next2, link: target };
      }
    }
    if (anchor !== void 0) {
      flow.look ??= next2;
      flow.parts.push({ kind: "anchor", name: anchor });
      flow.open = null;
      flow.lastRun = null;
    }
    if (tagName === "q") {
      addText(flow, "\u201C", next2);
    }
    walkChildren(reader, node, flow, next2, depth + 1);
    if (tagName === "q") {
      addText(flow, "\u201D", next2);
    }
    return;
  }
  flush(flow, context);
  if (anchor !== void 0) {
    context.anchors.push(anchor);
  }
  const root = flow.nest === 0;
  if (root && isBreak(css.get("break-before") ?? css.get("page-break-before")) && flow.blocks.length > 0) {
    flow.blocks.push({ kind: "pageBreak" });
  }
  const next = lookOf(node, tagName, css, look, true);
  const nested = flow.nest < MAX_NEST;
  if (tagName === "hr") {
    flow.blocks.push({ kind: "rule" });
  } else if ((tagName === "ul" || tagName === "ol") && nested) {
    list(reader, node, flow, next, depth, css);
  } else if (tagName === "table" && nested) {
    table(reader, node, flow, next, depth, css);
  } else if (tagName === "blockquote" && nested) {
    const blocks = blocksOf(
      reader,
      node,
      flow,
      next.indent === 0 ? next : { ...next, indent: 0 },
      depth
    );
    if (blocks.length > 0) {
      flow.blocks.push(
        next.direction === context.direction ? { kind: "quote", blocks } : { kind: "quote", blocks, direction: next.direction }
      );
    }
  } else if (tagName === "pre") {
    const inner = flowOf(flow.nest, false, void 0);
    walkChildren(
      reader,
      node,
      inner,
      { ...next, pre: true, inCode: true, code: false, indent: 0 },
      depth + 1
    );
    if (inner.lastRun !== null && inner.lastRun.text.endsWith("\n")) {
      inner.lastRun.text = inner.lastRun.text.slice(0, -1);
    }
    flush(inner, context);
    for (const item of inner.blocks) {
      if (typeof item === "string") {
        flow.blocks.push({ kind: "code", content: item });
      } else if (item.kind === "paragraph" || item.kind === "heading" || item.kind === "caption") {
        const code = {
          kind: "code",
          content: item.content
        };
        if (item.anchors !== void 0) {
          code.anchors = item.anchors;
        }
        if (item.lang !== void 0) {
          code.lang = item.lang;
        }
        flow.blocks.push(code);
      } else {
        flow.blocks.push(item);
      }
    }
  } else if (tagName === "figure" && nested) {
    const blocks = blocksOf(reader, node, flow, next, depth, { figure: true });
    const kindOf = (item) => typeof item === "string" ? "paragraph" : item.kind;
    const images = blocks.filter((item) => kindOf(item) === "image");
    const captions = blocks.filter((item) => kindOf(item) === "caption");
    if (images.length === 1 && captions.length <= 1 && blocks.length === 1 + captions.length) {
      flow.blocks.push({ kind: "figure", blocks: [...images, ...captions] });
    } else {
      for (const item of blocks) {
        flow.blocks.push(
          typeof item !== "string" && item.kind === "caption" ? { ...item, kind: "paragraph" } : item
        );
      }
    }
  } else if (tagName === "dd" && nested) {
    const blocks = blocksOf(
      reader,
      node,
      flow,
      next.indent === 0 ? next : { ...next, indent: 0 },
      depth
    );
    if (blocks.length > 0) {
      flow.blocks.push({ kind: "group", style: { indent: DESCRIPTION_INDENT }, blocks });
    }
  } else {
    const before = { kind: flow.kind, space: flow.space, keep: flow.keep };
    let inner = next;
    if (heading) {
      flow.kind = Number(tagName[1]);
    } else if (tagName === "figcaption" && flow.figure) {
      flow.kind = "caption";
    } else if (tagName === "dt" || tagName === "summary") {
      inner = next.bold === void 0 ? { ...next, bold: true } : next;
      flow.keep = tagName === "dt";
    }
    if (heading || tagName === "p") {
      const em = next.size ?? next.base;
      const above = lengthOf(css.get("margin-top"), em, TEXT_SIZE);
      const below = lengthOf(css.get("margin-bottom"), em, TEXT_SIZE);
      flow.space = above === void 0 && below === void 0 ? null : {
        before: above === void 0 ? void 0 : clamp(above, 0, MAX_LENGTH),
        after: below === void 0 ? void 0 : clamp(below, 0, MAX_LENGTH)
      };
    }
    walkChildren(reader, node, flow, inner, depth + 1);
    flush(flow, context);
    flow.kind = before.kind;
    flow.space = before.space;
    flow.keep = before.keep;
  }
  if (root && isBreak(css.get("break-after") ?? css.get("page-break-after"))) {
    flow.blocks.push({ kind: "pageBreak" });
  }
}
function eachElement(root, call) {
  const stack = [root];
  while (stack.length > 0) {
    const node = stack.pop();
    if (node.tagName !== void 0) {
      call(node, node.tagName);
    }
    const list2 = children(node);
    for (let index = list2.length - 1; index >= 0; index -= 1) {
      stack.push(list2[index]);
    }
  }
}
function readHTML(html, options = {}) {
  if (typeof html !== "string") {
    throw new PDFSmithError(
      "The first argument of `readHTML` is not a text. The reader makes the input of a render from a text of HTML. Pass the HTML as a string.",
      "invalid-input"
    );
  }
  if (typeof options !== "object" || options === null) {
    throw new PDFSmithError(
      "The options of `readHTML` are not an object. The reader takes the address of the document and the function `onSkip` from them. Pass an object, or no second argument.",
      "invalid-option"
    );
  }
  const { onSkip } = options;
  let baseURL = options.baseURL;
  if (baseURL !== void 0) {
    let valid = typeof baseURL === "string";
    try {
      valid = valid && new URL(baseURL).href !== "";
    } catch {
      valid = false;
    }
    if (!valid) {
      throw new PDFSmithError(
        'The option `baseURL` of `readHTML` is not an absolute URL. The reader resolves each relative address of the document with it. Pass a URL such as "https://example.com/docs/", or remove the option.',
        "invalid-option"
      );
    }
  }
  if (onSkip !== void 0 && typeof onSkip !== "function") {
    throw new PDFSmithError(
      "The option `onSkip` of `readHTML` is not a function. The reader calls it for each element that it does not put into the file. Pass a function, or remove the option.",
      "invalid-option"
    );
  }
  const document = (0, import_parse5.parse)(html, { scriptingEnabled: false });
  const root = children(document).find((node) => isElement(node, "html"));
  const head = root === void 0 ? void 0 : children(root).find((node) => isElement(node, "head"));
  const body = root === void 0 ? void 0 : children(root).find((node) => isElement(node, "body"));
  let title;
  let author;
  let subject;
  let keywords;
  const targets = /* @__PURE__ */ new Set();
  const ids = /* @__PURE__ */ new Set();
  eachElement(document, (node, tagName) => {
    const id = idOf(
      attribute(node, "id") ?? (tagName === "a" ? attribute(node, "name") : void 0)
    );
    if (id !== void 0) {
      ids.add(id);
    }
    if (tagName === "a") {
      const href = attribute(node, "href")?.trim();
      const name = href !== void 0 && href.startsWith("#") ? idOf(href.slice(1)) : void 0;
      if (name !== void 0) {
        targets.add(name);
      }
    }
  });
  if (head !== void 0) {
    for (const node of children(head)) {
      if (isElement(node, "title") && title === void 0) {
        title = textOf({ nodeName: "#fragment", childNodes: children(node) }).replace(WHITE_SPACE, " ").trim();
      } else if (isElement(node, "style") || isElement(node, "link") && /\bstylesheet\b/i.test(attribute(node, "rel") ?? "")) {
        onSkip?.("style");
      } else if (isElement(node, "meta")) {
        const name = attribute(node, "name")?.trim().toLowerCase();
        const content = attribute(node, "content")?.replace(WHITE_SPACE, " ").trim();
        if (content !== void 0 && content !== "") {
          if (name === "author") {
            author ??= content;
          } else if (name === "description") {
            subject ??= content;
          } else if (name === "keywords") {
            keywords ??= content;
          }
        }
      } else if (isElement(node, "base") && baseURL === void 0) {
        try {
          baseURL = new URL(attribute(node, "href") ?? "").href;
        } catch {
        }
      }
    }
  }
  const lang = root === void 0 ? void 0 : languageOf(attribute(root, "lang"));
  const dir = root === void 0 ? void 0 : attribute(root, "dir")?.trim().toLowerCase();
  const direction = dir === "rtl" ? "rtl" : "ltr";
  const context = {
    baseURL,
    skip: (tagName) => onSkip?.(tagName),
    lang,
    direction,
    ids,
    targets,
    anchored: /* @__PURE__ */ new Set(),
    anchors: []
  };
  const look = {
    bold: void 0,
    italic: void 0,
    underline: void 0,
    strike: void 0,
    code: false,
    color: void 0,
    highlight: void 0,
    size: void 0,
    verticalAlign: void 0,
    lang: void 0,
    link: null,
    pre: false,
    inCode: false,
    align: void 0,
    direction,
    blockLang: lang,
    lineHeight: void 0,
    indent: 0,
    base: TEXT_SIZE
  };
  const flow = flowOf(0, false, void 0);
  if (body !== void 0) {
    walk({ context, box: null }, body, flow, look, 0);
    flush(flow, context);
  }
  while (flow.blocks.length > 0) {
    const last = flow.blocks.at(-1);
    if (typeof last === "string" || last === void 0 || last.kind !== "pageBreak") {
      break;
    }
    flow.blocks.pop();
  }
  const input = { blocks: flow.blocks };
  if (title !== void 0 && title !== "") {
    input.title = title;
  }
  if (author !== void 0) {
    input.author = author;
  }
  if (subject !== void 0) {
    input.subject = subject;
  }
  if (keywords !== void 0) {
    input.keywords = keywords;
  }
  if (lang !== void 0) {
    input.lang = lang;
  }
  if (direction === "rtl") {
    input.direction = direction;
  }
  return input;
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  readHTML
});
//# sourceMappingURL=html.cjs.map