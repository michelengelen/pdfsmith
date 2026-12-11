import {
  PDFSmithError
} from "./chunk-OAOHO4C7.js";

// src/fonts.ts
var STANDARD_TEXT_FAMILY = "Helvetica";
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
function createFontSet(faces = [], textFamily = null, codeFamily = null) {
  const fallback = [];
  for (const face of faces) {
    if (!fallback.includes(face.family)) {
      fallback.push(face.family);
    }
  }
  return {
    faces: [...faces, ...STANDARD_FACES],
    textFamily: textFamily ?? (faces.length === 0 ? STANDARD_TEXT_FAMILY : faces[0].family),
    codeFamily: codeFamily ?? STANDARD_CODE_FAMILY,
    fallback
  };
}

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
var MAX_HEADING_TEXT = 100;
function skippedHeadings(blocks2, notes) {
  const found = [];
  const seen = /* @__PURE__ */ new Set();
  let previous = 0;
  const walk = (list2) => {
    for (const block2 of list2) {
      switch (block2.kind) {
        case "heading": {
          if (block2.level > previous + 1) {
            let text = "";
            for (const inline of block2.content) {
              if (inline.kind === "text") {
                text += inline.text;
              } else if (inline.kind === "link") {
                for (const part of inline.content) {
                  text += part.kind === "text" ? part.text : " ";
                }
              } else if (inline.kind === "break") {
                text += " ";
              }
              if (text.length > MAX_HEADING_TEXT) {
                break;
              }
            }
            text = text.replace(/\s+/g, " ").trim();
            found.push({
              level: block2.level,
              previous,
              text: wellFormedText(text.slice(0, MAX_HEADING_TEXT))
            });
          }
          previous = block2.level;
          break;
        }
        case "list":
          for (const item of block2.items) {
            walk(item.blocks);
          }
          break;
        case "quote":
        case "box":
        case "group":
        case "figure":
          walk(block2.blocks);
          break;
        case "table":
          for (const row of block2.rows) {
            for (const cell of row.cells) {
              walk(cell.blocks);
            }
          }
          break;
        default:
      }
      if ("content" in block2) {
        for (const inline of block2.content) {
          if (inline.kind === "noteRef" && !seen.has(inline.note)) {
            seen.add(inline.note);
            const note = notes[inline.note];
            if (note !== void 0) {
              walk(note.blocks);
            }
          }
        }
      }
    }
  };
  walk(blocks2);
  return found;
}
var MAX_DEPTH = 200;
var MAX_PATH = 240;
var MAX_LENGTH = 14400;
var MAX_FONT_SIZE = 2e3;
var MAX_LINE_HEIGHT = 10;
var MAX_SPAN = 1e3;
var MAX_COLUMNS = 1e3;
var MAX_NAME = 200;
var MAX_URL = 2048;
var MAX_ALT = 2e3;
var MAX_ADDRESSES = 1e5;
var MAX_ADDRESS = 3e7;
var TEXT_SIZE = 11;
var HEADING_SIZES = [24, 18, 15, 13, 11, 11];
var HEADING_BEFORE = [18, 14, 12, 10, 10, 10];
var HEADING_AFTER = [8, 6, 6, 4, 4, 4];
var SMALL_SCALE = 10 / 11;
var NOTE_SCALE = 0.8;
var BLOCK_SPACE = 8;
var LINK_COLOR = "#1155CC";
var RULE_COLOR = "#C8C8C8";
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
var TABLE = {
  spaceBefore: BLOCK_SPACE,
  spaceAfter: BLOCK_SPACE,
  paddingX: 5,
  paddingY: 3,
  border: "#999999",
  borderWidth: 0.5
};
var NUMBERING = {
  bullet: "Disc",
  ordered: "Decimal",
  task: "None"
};
var NUMBERINGS = [
  "None",
  "Disc",
  "Circle",
  "Square",
  "Decimal",
  "LowerAlpha",
  "UpperAlpha",
  "LowerRoman",
  "UpperRoman"
];
var TOP_LEVEL = /^blocks\[\d+\]$/;
var BLOCK_KINDS = [
  "paragraph",
  "heading",
  "unmapped",
  "code",
  "caption",
  "list",
  "quote",
  "box",
  "group",
  "figure",
  "image",
  "rule",
  "pageBreak",
  "toc",
  "table"
];
var INLINE_KINDS = ["text", "break", "link", "anchor", "noteRef"];
var RUN_STYLE_KEYS = [
  "family",
  "size",
  "bold",
  "italic",
  "underline",
  "strike",
  "color",
  "highlight",
  "code",
  "verticalAlign",
  "lang"
];
var LANGUAGE = /^[a-z]{1,8}(?:-[\da-z]{1,8})*$/i;
var COLOR = /^#(?:[\da-f]{3}|[\da-f]{6})$/i;
var PERCENT = /^((?:\d*\.)?\d+)%$/;
var LINK_PROTOCOLS = /* @__PURE__ */ new Set(["http:", "https:", "mailto:", "tel:"]);
function fail(path, problem, solution) {
  const place = path.length > MAX_PATH ? `${path.slice(0, 80)}...${path.slice(80 - MAX_PATH)}` : path;
  throw new PDFSmithError(
    `The value at \`${place}\` of the input ${problem}. The render makes the file from the input, so it cannot use this value. ` + solution,
    "invalid-input"
  );
}
function show(value) {
  if (typeof value === "string") {
    return JSON.stringify(value.length > 40 ? `${value.slice(0, 40)}...` : value);
  }
  if (Array.isArray(value)) {
    return "a list";
  }
  return value === null || typeof value !== "object" ? String(value) : "an object";
}
function isFields(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function fields(value, path, keys) {
  if (!isFields(value)) {
    return fail(path, `is ${show(value)}, not an object`, "Pass an object.");
  }
  for (const key in value) {
    if (!keys.includes(key)) {
      return fail(
        `${path}.${key}`,
        "has a name that the render does not know",
        `Use one of the names ${keys.map((name2) => `\`${name2}\``).join(", ")}, or remove the field.`
      );
    }
  }
  return value;
}
function list(value, path) {
  return Array.isArray(value) ? value : fail(path, `is ${show(value)}, not a list`, "Pass a list.");
}
function number(value, path, min, max, missing) {
  if (value === void 0) {
    return missing;
  }
  return typeof value === "number" && value >= min && value <= max ? value : fail(
    path,
    `is ${show(value)}, not a number from ${min} to ${max}`,
    `Pass a number from ${min} to ${max}, or remove the field.`
  );
}
function integer(value, path, min, max, missing) {
  const result = number(value, path, min, max, missing);
  return Number.isInteger(result) ? result : fail(path, `is ${show(value)}, not a whole number`, "Pass a whole number.");
}
function boolean(value, path, missing) {
  if (value === void 0) {
    return missing;
  }
  return typeof value === "boolean" ? value : fail(path, `is ${show(value)}, not \`true\` or \`false\``, "Pass `true` or `false`.");
}
var MAYBE_NOT_TEXT = /[\uD800-\uDFFF\uFDD0-\uFDEF\uFFFE\uFFFF]/;
var NOT_TEXT = /[\p{Cs}\p{Noncharacter_Code_Point}]/gu;
function wellFormedText(text) {
  return MAYBE_NOT_TEXT.test(text) ? text.replace(NOT_TEXT, "\uFFFD") : text;
}
function string(value, path, max) {
  return typeof value === "string" && value.length <= max ? wellFormedText(value) : fail(
    path,
    typeof value === "string" ? `has more than ${max} characters` : `is ${show(value)}, not a text`,
    `Pass a text of ${max} characters at most.`
  );
}
function optionalString(value, path, max) {
  return value === void 0 || value === null ? null : string(value, path, max);
}
function oneOf(value, path, values, missing) {
  if (value === void 0) {
    return missing;
  }
  return values.includes(value) ? value : fail(
    path,
    `is ${show(value)}`,
    `Use one of the values ${values.map((item) => `"${item}"`).join(", ")}.`
  );
}
function color(value, path, missing) {
  if (value === void 0) {
    return missing;
  }
  if (value === null) {
    return null;
  }
  if (typeof value !== "string" || !COLOR.test(value)) {
    return fail(
      path,
      `is ${show(value)}, not a color`,
      "Pass a color as `#RRGGBB` or `#RGB`, or `null` for no color."
    );
  }
  const hex = value.length === 4 ? value.replace(/[\da-f]/gi, "$&$&") : value;
  return hex.toUpperCase();
}
function language(value, path) {
  if (value === void 0 || value === null) {
    return null;
  }
  return typeof value === "string" && value.length <= 35 && LANGUAGE.test(value) ? value : fail(
    path,
    `is ${show(value)}, not a language tag`,
    'Pass a tag such as "en" or "de-CH", or remove the field.'
  );
}
function direction(value, path, missing) {
  return oneOf(value, path, ["ltr", "rtl"], missing);
}
function runStyle(value, path, base) {
  if (value === void 0) {
    return base;
  }
  const style = fields(value, path, RUN_STYLE_KEYS);
  return runFields(style, path, base);
}
function runFields(style, path, base) {
  const size = style.size;
  return {
    family: style.family === void 0 ? base.family : optionalString(style.family, `${path}.family`, MAX_NAME),
    size: size === void 0 || size === null ? size === null ? null : base.size : number(size, `${path}.size`, 0.5, MAX_FONT_SIZE, 0),
    bold: boolean(style.bold, `${path}.bold`, base.bold),
    italic: boolean(style.italic, `${path}.italic`, base.italic),
    underline: boolean(style.underline, `${path}.underline`, base.underline),
    strike: boolean(style.strike, `${path}.strike`, base.strike),
    color: color(style.color, `${path}.color`, base.color),
    highlight: color(style.highlight, `${path}.highlight`, base.highlight),
    code: boolean(style.code, `${path}.code`, base.code),
    verticalAlign: oneOf(
      style.verticalAlign,
      `${path}.verticalAlign`,
      ["baseline", "superscript", "subscript"],
      base.verticalAlign
    ),
    lang: style.lang === void 0 ? base.lang : language(style.lang, `${path}.lang`)
  };
}
function blockStyle(value, path, base) {
  if (value === void 0) {
    return base;
  }
  const style = fields(value, path, [
    "size",
    "lineHeight",
    "spaceBefore",
    "spaceAfter",
    "keepWithNext",
    "align",
    "indent",
    "direction"
  ]);
  const own = direction(style.direction, `${path}.direction`, base.direction);
  let align = base.align;
  if (style.direction !== void 0 && own !== base.direction && base.align !== "center") {
    align = base.align === "justify" ? "justify" : own === "rtl" ? "right" : "left";
  }
  const given = oneOf(
    style.align,
    `${path}.align`,
    ["left", "center", "right", "justify", "start", "end"],
    align
  );
  if (given === "start") {
    align = own === "rtl" ? "right" : "left";
  } else if (given === "end") {
    align = own === "rtl" ? "left" : "right";
  } else {
    align = given;
  }
  return {
    size: number(style.size, `${path}.size`, 0.5, MAX_FONT_SIZE, base.size),
    lineHeight: number(
      style.lineHeight,
      `${path}.lineHeight`,
      0.5,
      MAX_LINE_HEIGHT,
      base.lineHeight
    ),
    spaceBefore: number(style.spaceBefore, `${path}.spaceBefore`, 0, MAX_LENGTH, base.spaceBefore),
    spaceAfter: number(style.spaceAfter, `${path}.spaceAfter`, 0, MAX_LENGTH, base.spaceAfter),
    keepWithNext: boolean(style.keepWithNext, `${path}.keepWithNext`, base.keepWithNext),
    align,
    indent: number(style.indent, `${path}.indent`, 0, MAX_LENGTH, base.indent),
    direction: own
  };
}
function containerStyle(value, path, base) {
  if (value === void 0) {
    return base;
  }
  const style = fields(value, path, Object.keys(NO_BOX));
  const space = (key) => number(style[key], `${path}.${key}`, 0, MAX_LENGTH, base[key]);
  return {
    spaceBefore: space("spaceBefore"),
    spaceAfter: space("spaceAfter"),
    indent: space("indent"),
    padding: space("padding"),
    inset: space("inset"),
    bar: color(style.bar, `${path}.bar`, base.bar),
    barWidth: space("barWidth"),
    fill: color(style.fill, `${path}.fill`, base.fill),
    border: color(style.border, `${path}.border`, base.border)
  };
}
function tableStyle(value, path) {
  if (value === void 0) {
    return TABLE;
  }
  const style = fields(value, path, Object.keys(TABLE));
  const space = (key) => number(style[key], `${path}.${key}`, 0, MAX_LENGTH, TABLE[key]);
  return {
    spaceBefore: space("spaceBefore"),
    spaceAfter: space("spaceAfter"),
    paddingX: space("paddingX"),
    paddingY: space("paddingY"),
    border: color(style.border, `${path}.border`, TABLE.border),
    borderWidth: space("borderWidth")
  };
}
function textPart(value, path, base) {
  if (typeof value === "string") {
    return { kind: "text", text: value, style: base };
  }
  if (isFields(value) && value.kind === "break") {
    const part2 = fields(value, path, ["kind", "style"]);
    return { kind: "break", style: runStyle(part2.style, `${path}.style`, base) };
  }
  const part = fields(value, path, ["kind", "text", "style", ...RUN_STYLE_KEYS]);
  if (part.kind !== void 0 && part.kind !== "text") {
    return fail(
      `${path}.kind`,
      `is ${show(part.kind)}`,
      "A text here is a string, a run with `text`, or a break."
    );
  }
  if (typeof part.text !== "string") {
    return fail(`${path}.text`, `is ${show(part.text)}, not a text`, "Pass the text of the run.");
  }
  const style = runFields(part, path, runStyle(part.style, `${path}.style`, base));
  return { kind: "text", text: part.text, style };
}
function inlines(value, path, base, context) {
  if (typeof value === "string") {
    return [{ kind: "text", text: value, style: base }];
  }
  return list(value, path).map((item, index) => {
    const at = `${path}[${index}]`;
    if (typeof item === "string" || !isFields(item)) {
      return textPart(item, at, base);
    }
    const kind = oneOf(item.kind, `${at}.kind`, INLINE_KINDS, "text");
    if (kind === "anchor") {
      const part = fields(item, at, ["kind", "name"]);
      const anchor = name(part.name, `${at}.name`);
      context.anchors.add(anchor);
      return { kind, name: anchor };
    }
    if (kind === "noteRef") {
      const part = fields(item, at, ["kind", "note", "label", "title", "style"]);
      if (part.note === void 0 || context.noteLabels.length === 0) {
        return fail(
          `${at}.note`,
          "names a note, and the input has no note of this index",
          "Pass the index of a note of the list `notes`."
        );
      }
      const note = integer(part.note, `${at}.note`, 0, context.noteLabels.length - 1, 0);
      const label = part.label === void 0 ? context.noteLabels[note] : string(part.label, `${at}.label`, MAX_NAME);
      return {
        kind,
        note,
        label,
        title: part.title === void 0 ? `Footnote ${label}` : string(part.title, `${at}.title`, MAX_ALT),
        style: runStyle(part.style, `${at}.style`, { ...base, verticalAlign: "superscript" })
      };
    }
    if (kind === "link") {
      const part = fields(item, at, ["kind", "url", "anchor", "title", "content"]);
      const look = { ...base, color: base.color ?? LINK_COLOR, underline: true };
      const content = typeof part.content === "string" ? [textPart(part.content, `${at}.content`, look)] : list(part.content, `${at}.content`).map(
        (child, place) => textPart(child, `${at}.content[${place}]`, look)
      );
      const address = url(part.url, `${at}.url`);
      const anchor = part.anchor === void 0 || part.anchor === null ? null : name(part.anchor, `${at}.anchor`);
      if (anchor !== null && address === null) {
        context.linked.add(anchor);
      }
      return {
        kind,
        url: address,
        anchor,
        title: optionalString(part.title, `${at}.title`, MAX_ALT),
        content
      };
    }
    return textPart(item, at, base);
  });
}
function name(value, path) {
  const result = string(value, path, MAX_NAME);
  return result === "" ? fail(path, "is an empty text", "Pass the name of the anchor.") : result;
}
function url(value, path) {
  if (value === void 0 || value === null) {
    return null;
  }
  const text = string(value, path, MAX_URL);
  let protocol = "";
  try {
    protocol = new URL(text).protocol;
  } catch {
  }
  return LINK_PROTOCOLS.has(protocol) ? text : fail(
    path,
    `is ${show(text)}, not an absolute URL that a link of the file can have`,
    "Pass a URL with the protocol `http`, `https`, `mailto`, or `tel`."
  );
}
var TEXT_BLOCK_KEYS = ["kind", "content", "style", "anchors", "lang"];
function textBlock(block2, path, style, run, context) {
  return {
    style: blockStyle(block2.style, `${path}.style`, style),
    anchors: block2.anchors === void 0 ? [] : list(block2.anchors, `${path}.anchors`).map((item, index) => {
      const anchor = name(item, `${path}.anchors[${index}]`);
      context.anchors.add(anchor);
      return anchor;
    }),
    lang: language(block2.lang, `${path}.lang`),
    content: inlines(block2.content, `${path}.content`, run, context)
  };
}
function caption(value, path, place, context) {
  const style = {
    ...place.text,
    size: place.text.size * SMALL_SCALE,
    spaceBefore: 4,
    spaceAfter: 8
  };
  if (typeof value === "string") {
    return {
      kind: "caption",
      style,
      anchors: [],
      lang: null,
      content: inlines(value, path, PLAIN, context)
    };
  }
  const block2 = fields(value, path, TEXT_BLOCK_KEYS);
  if (block2.kind !== "caption") {
    return fail(
      `${path}.kind`,
      `is ${show(block2.kind)}`,
      'A caption is a text, or a block of the kind "caption".'
    );
  }
  return { kind: "caption", ...textBlock(block2, path, style, PLAIN, context) };
}
function marker(listKind, numbering, index, checked) {
  if (listKind === "task") {
    return { kind: "box", checked, alt: checked ? "Done" : "Not done" };
  }
  switch (numbering) {
    case "None":
      return { kind: "text", text: "" };
    case "Disc":
      return { kind: "disc" };
    case "Circle":
      return { kind: "circle" };
    case "Square":
      return { kind: "square" };
    default:
      return { kind: "text", text: `${counterText(index, numbering)}.` };
  }
}
function listMarker(value, path) {
  const kind = isFields(value) ? value.kind : void 0;
  if (kind === "text") {
    const item = fields(value, path, ["kind", "text"]);
    return { kind, text: string(item.text, `${path}.text`, MAX_NAME) };
  }
  if (kind === "box") {
    const item = fields(value, path, ["kind", "checked", "alt"]);
    return {
      kind,
      checked: boolean(item.checked, `${path}.checked`, false),
      alt: item.alt === void 0 ? "" : string(item.alt, `${path}.alt`, MAX_ALT)
    };
  }
  fields(value, path, ["kind"]);
  return { kind: oneOf(kind, `${path}.kind`, ["disc", "circle", "square"], "disc") };
}
function length(value, path) {
  if (value === void 0 || value === null) {
    return null;
  }
  if (typeof value === "string") {
    const percent = PERCENT.exec(value);
    return percent === null ? fail(path, `is ${show(value)}`, 'Pass a number of points, or a percent such as "50%".') : { value: number(Number(percent[1]), path, 0, 100, 0), unit: "%" };
  }
  if (typeof value === "number") {
    return { value: number(value, path, 0, MAX_LENGTH, 0), unit: "pt" };
  }
  const item = fields(value, path, ["value", "unit"]);
  const unit = oneOf(item.unit, `${path}.unit`, ["pt", "%"], "pt");
  if (item.value === void 0) {
    return fail(`${path}.value`, "is missing", "Pass the number of the length.");
  }
  return {
    value: number(item.value, `${path}.value`, 0, unit === "%" ? 100 : MAX_LENGTH, 0),
    unit
  };
}
function blocks(value, path, place, context) {
  if (place.depth > MAX_DEPTH) {
    return fail(path, `is more than ${MAX_DEPTH} levels deep`, "Put the blocks in fewer levels.");
  }
  return list(value, path).map((item, index) => block(item, `${path}[${index}]`, place, context));
}
function block(value, path, place, context) {
  const text = place.text;
  const inside = { text, depth: place.depth + 1 };
  if (typeof value === "string") {
    return {
      kind: "paragraph",
      style: text,
      anchors: [],
      lang: null,
      content: inlines(value, path, PLAIN, context)
    };
  }
  if (!isFields(value)) {
    return fail(
      path,
      `is ${show(value)}, not a block`,
      "Pass a text, or an object with a field `kind`."
    );
  }
  if (value.kind === void 0) {
    return fail(
      `${path}.kind`,
      "is missing",
      `Use one of the kinds ${BLOCK_KINDS.map((kind2) => `"${kind2}"`).join(", ")}.`
    );
  }
  const kind = oneOf(value.kind, `${path}.kind`, BLOCK_KINDS, "paragraph");
  switch (kind) {
    case "paragraph":
      return {
        kind,
        ...textBlock(fields(value, path, TEXT_BLOCK_KEYS), path, text, PLAIN, context)
      };
    case "caption":
      return caption(value, path, place, context);
    case "unmapped": {
      const item = fields(value, path, [...TEXT_BLOCK_KEYS, "nodeType"]);
      return {
        kind,
        ...textBlock(item, path, text, PLAIN, context),
        nodeType: string(item.nodeType, `${path}.nodeType`, MAX_NAME)
      };
    }
    case "heading": {
      const item = fields(value, path, [...TEXT_BLOCK_KEYS, "level"]);
      const level = integer(item.level, `${path}.level`, 1, 6, 1);
      const scale = text.size / TEXT_SIZE;
      const style = {
        ...text,
        size: HEADING_SIZES[level - 1] * scale,
        lineHeight: Math.min(text.lineHeight, 1.2),
        spaceBefore: HEADING_BEFORE[level - 1] * scale,
        spaceAfter: HEADING_AFTER[level - 1] * scale,
        keepWithNext: true,
        indent: 0
      };
      return { kind, level, ...textBlock(item, path, style, { ...PLAIN, bold: true }, context) };
    }
    case "code": {
      const item = fields(value, path, [...TEXT_BLOCK_KEYS, "box"]);
      const style = {
        ...text,
        size: text.size * SMALL_SCALE,
        spaceAfter: 0,
        align: "left",
        direction: "ltr",
        indent: 0
      };
      return {
        kind,
        // The text of a code block has the font of the code, without the background of inline code.
        ...textBlock(item, path, style, context.codeRun, context),
        box: containerStyle(item.box, `${path}.box`, BOXES.code)
      };
    }
    case "list": {
      const item = fields(value, path, [
        "kind",
        "listKind",
        "numbering",
        "start",
        "style",
        "items"
      ]);
      const listKind = oneOf(
        item.listKind,
        `${path}.listKind`,
        ["bullet", "ordered", "task"],
        "bullet"
      );
      const start = integer(item.start, `${path}.start`, 0, 1e9, 1);
      const numbering = oneOf(item.numbering, `${path}.numbering`, NUMBERINGS, NUMBERING[listKind]);
      const itemPlace = { text: { ...text, spaceAfter: 3, indent: 0 }, depth: inside.depth };
      const items = list(item.items, `${path}.items`).map((entry, index) => {
        const at = `${path}.items[${index}]`;
        if (typeof entry === "string" || Array.isArray(entry)) {
          return {
            kind: "listItem",
            marker: marker(listKind, numbering, start + index, false),
            blocks: typeof entry === "string" ? [block(entry, at, itemPlace, context)] : blocks(entry, at, itemPlace, context)
          };
        }
        const own = fields(entry, at, ["kind", "blocks", "marker", "checked"]);
        if (own.kind !== void 0 && own.kind !== "listItem") {
          return fail(
            `${at}.kind`,
            `is ${show(own.kind)}`,
            'An item of a list has the kind "listItem", or no kind.'
          );
        }
        return {
          kind: "listItem",
          marker: own.marker === void 0 ? marker(
            listKind,
            numbering,
            start + index,
            boolean(own.checked, `${at}.checked`, false)
          ) : listMarker(own.marker, `${at}.marker`),
          blocks: blocks(own.blocks, `${at}.blocks`, itemPlace, context)
        };
      });
      return {
        kind,
        listKind,
        numbering,
        style: blockStyle(item.style, `${path}.style`, {
          ...text,
          spaceBefore: 0,
          spaceAfter: BLOCK_SPACE
        }),
        items
      };
    }
    case "quote":
    case "box":
    case "group": {
      const item = fields(value, path, ["kind", "name", "style", "direction", "blocks"]);
      const own = direction(item.direction, `${path}.direction`, text.direction);
      return {
        kind,
        name: optionalString(item.name, `${path}.name`, MAX_NAME),
        style: containerStyle(item.style, `${path}.style`, BOXES[kind]),
        direction: own,
        blocks: blocks(item.blocks, `${path}.blocks`, inPlace(inside, own), context)
      };
    }
    case "figure": {
      const item = fields(value, path, ["kind", "blocks"]);
      return { kind, blocks: blocks(item.blocks, `${path}.blocks`, inside, context) };
    }
    case "image": {
      const item = fields(value, path, [
        "kind",
        "src",
        "image",
        "width",
        "height",
        "align",
        "alt",
        "style"
      ]);
      let image;
      if (item.src !== void 0) {
        const src = string(item.src, `${path}.src`, MAX_ADDRESS);
        const known = context.sources.get(src);
        if (known === void 0) {
          if (context.images.length >= MAX_ADDRESSES) {
            return fail(
              `${path}.src`,
              `is address number ${MAX_ADDRESSES + 1}`,
              `Use ${MAX_ADDRESSES} addresses at most.`
            );
          }
          image = context.images.length;
          context.images.push(src);
          context.sources.set(src, image);
        } else {
          image = known;
        }
      } else if (item.image === void 0 || context.images.length === 0) {
        return fail(
          path,
          "names no image",
          "Pass the address of the image in `src`, or its index of the list `images` in `image`."
        );
      } else {
        image = integer(item.image, `${path}.image`, 0, context.images.length - 1, 0);
      }
      const alt = optionalString(item.alt, `${path}.alt`, MAX_ALT);
      if (alt === null) {
        context.withoutAlt.add(image);
      }
      return {
        kind,
        image,
        width: length(item.width, `${path}.width`),
        height: item.height === void 0 || item.height === null ? null : number(item.height, `${path}.height`, 0, MAX_LENGTH, 0),
        align: oneOf(
          item.align,
          `${path}.align`,
          ["left", "center", "right"],
          text.direction === "rtl" ? "right" : "left"
        ),
        alt,
        style: blockStyle(item.style, `${path}.style`, text)
      };
    }
    case "rule": {
      const item = fields(value, path, ["kind", "color", "style"]);
      return {
        kind,
        style: blockStyle(item.style, `${path}.style`, {
          ...text,
          spaceBefore: BLOCK_SPACE,
          spaceAfter: BLOCK_SPACE
        }),
        color: color(item.color, `${path}.color`, RULE_COLOR) ?? RULE_COLOR
      };
    }
    case "pageBreak":
      fields(value, path, ["kind"]);
      return { kind };
    case "toc": {
      if (!TOP_LEVEL.test(path)) {
        return fail(
          path,
          "is a table of contents inside another block or a note",
          "Put the block in the list `blocks` of the input."
        );
      }
      const item = fields(value, path, ["kind", "maxLevel", "style"]);
      return {
        kind,
        maxLevel: integer(item.maxLevel, `${path}.maxLevel`, 1, 6, 3),
        style: blockStyle(item.style, `${path}.style`, {
          ...text,
          spaceAfter: BLOCK_SPACE,
          keepWithNext: false
        })
      };
    }
    default:
      return table(value, path, inside, context);
  }
}
function inPlace(place, own) {
  if (own === place.text.direction) {
    return place;
  }
  let align = place.text.align;
  if (align === "left" || align === "right") {
    align = own === "rtl" ? "right" : "left";
  }
  return { text: { ...place.text, direction: own, align }, depth: place.depth };
}
function table(value, path, place, context) {
  const item = fields(value, path, [
    "kind",
    "rows",
    "headerRows",
    "columnWidths",
    "caption",
    "style",
    "direction",
    "layout"
  ]);
  const own = direction(item.direction, `${path}.direction`, place.text.direction);
  const inside = inPlace(place, own);
  const headerRows = integer(item.headerRows, `${path}.headerRows`, 0, 1e9, 0);
  const single = { text: { ...inside.text, spaceAfter: 0, indent: 0 }, depth: inside.depth };
  const many = { text: { ...inside.text, spaceAfter: 3, indent: 0 }, depth: inside.depth };
  const rows = list(item.rows, `${path}.rows`).map((row, rowIndex) => {
    const rowPath = `${path}.rows[${rowIndex}]`;
    const cells = Array.isArray(row) ? row : list(fields(row, rowPath, ["cells"]).cells, `${rowPath}.cells`);
    if (cells.length > MAX_COLUMNS) {
      return fail(
        rowPath,
        `has more than ${MAX_COLUMNS} cells`,
        `Use ${MAX_COLUMNS} cells in a row at most.`
      );
    }
    return {
      cells: cells.map((cell, cellIndex) => {
        const at = Array.isArray(row) ? `${rowPath}[${cellIndex}]` : `${rowPath}.cells[${cellIndex}]`;
        const inHeader = rowIndex < headerRows;
        const head = inHeader ? { ...PLAIN, bold: true } : PLAIN;
        if (typeof cell === "string") {
          return {
            colSpan: 1,
            rowSpan: 1,
            header: inHeader,
            background: null,
            verticalAlign: "top",
            blocks: [
              {
                kind: "paragraph",
                style: single.text,
                anchors: [],
                lang: null,
                content: inlines(cell, at, head, context)
              }
            ]
          };
        }
        const own2 = fields(cell, at, [
          "content",
          "blocks",
          "colSpan",
          "rowSpan",
          "header",
          "background",
          "verticalAlign",
          "align"
        ]);
        const header = boolean(own2.header, `${at}.header`, inHeader);
        const aligned = (place2) => own2.align === void 0 ? place2 : { text: blockStyle({ align: own2.align }, at, place2.text), depth: place2.depth };
        let cellBlocks;
        if (own2.blocks !== void 0) {
          if (own2.content !== void 0) {
            return fail(
              at,
              "has `content` and `blocks`",
              "Pass the text of the cell in `content`, or its blocks in `blocks`."
            );
          }
          cellBlocks = blocks(own2.blocks, `${at}.blocks`, aligned(many), context);
        } else {
          cellBlocks = [
            {
              kind: "paragraph",
              style: aligned(single).text,
              anchors: [],
              lang: null,
              content: inlines(
                own2.content ?? "",
                `${at}.content`,
                header ? { ...PLAIN, bold: true } : PLAIN,
                context
              )
            }
          ];
        }
        return {
          colSpan: integer(own2.colSpan, `${at}.colSpan`, 1, MAX_SPAN, 1),
          rowSpan: integer(own2.rowSpan, `${at}.rowSpan`, 1, MAX_SPAN, 1),
          header,
          background: color(own2.background, `${at}.background`, null),
          verticalAlign: oneOf(
            own2.verticalAlign,
            `${at}.verticalAlign`,
            ["top", "middle", "bottom"],
            "top"
          ),
          blocks: cellBlocks
        };
      })
    };
  });
  let columnWidths = null;
  if (item.columnWidths !== void 0 && item.columnWidths !== null) {
    const widths = list(item.columnWidths, `${path}.columnWidths`);
    if (widths.length > MAX_COLUMNS) {
      return fail(
        `${path}.columnWidths`,
        `has more than ${MAX_COLUMNS} widths`,
        `Use ${MAX_COLUMNS} columns at most.`
      );
    }
    columnWidths = widths.map(
      (width, index) => width === null ? null : number(width, `${path}.columnWidths[${index}]`, 0, MAX_LENGTH, 0)
    );
    if (widths.some((width) => width === void 0)) {
      return fail(
        `${path}.columnWidths`,
        "has an empty place",
        "Pass a number or `null` for each column."
      );
    }
    const columns = countTableColumns(item.rows);
    if (columns > 0 && widths.length !== columns) {
      return fail(
        `${path}.columnWidths`,
        `has ${widths.length} widths, and the table has ${columns} columns`,
        "Pass one number or `null` for each column, or remove the field."
      );
    }
  }
  return {
    kind: "table",
    columnWidths,
    rows,
    caption: item.caption === void 0 || item.caption === null ? null : caption(item.caption, `${path}.caption`, inside, context),
    style: tableStyle(item.style, `${path}.style`),
    direction: own,
    layout: boolean(item.layout, `${path}.layout`, false)
  };
}
function spanOf(value) {
  return typeof value === "number" && Number.isFinite(value) ? Math.min(Math.max(Math.trunc(value), 1), MAX_SPAN) : 1;
}
function countTableColumns(rows) {
  const busy = [];
  let width = 0;
  rows.forEach((row, r) => {
    const cells = Array.isArray(row) ? row : row.cells;
    let col = 0;
    for (const cell of Array.isArray(cells) ? cells : []) {
      while (col < MAX_COLUMNS && (busy[col] ?? 0) > r) {
        col += 1;
      }
      if (col >= MAX_COLUMNS) {
        break;
      }
      const own = typeof cell === "object" && cell !== null ? cell : null;
      const colSpan = spanOf(own?.colSpan);
      let span = 1;
      while (span < colSpan && col + span < MAX_COLUMNS && (busy[col + span] ?? 0) <= r) {
        span += 1;
      }
      const until = r + Math.min(spanOf(own?.rowSpan), rows.length - r);
      for (let c = col; c < col + span; c += 1) {
        busy[c] = until;
      }
      col += span;
      width = Math.max(width, col);
    }
  });
  return width;
}
function readDocument(input) {
  const start = input.direction === "rtl" ? "right" : "left";
  const text = blockStyle(input.style, "style", {
    size: TEXT_SIZE,
    lineHeight: 1.4,
    spaceBefore: 0,
    spaceAfter: 8,
    keepWithNext: false,
    align: start,
    indent: 0,
    direction: input.direction
  });
  const noteList = input.notes === void 0 ? [] : list(input.notes, "notes");
  const images = [...input.images];
  const noteLabels = noteList.map(
    (item, index) => isFields(item) && item.label !== void 0 ? string(item.label, `notes[${index}].label`, MAX_NAME) : String(index + 1)
  );
  const context = {
    images,
    sources: new Map(images.map((src, index) => [src, index])),
    noteLabels,
    codeRun: input.codeFamily === void 0 ? CODE_RUN : { ...PLAIN, family: input.codeFamily },
    withoutAlt: /* @__PURE__ */ new Set(),
    anchors: /* @__PURE__ */ new Set(),
    linked: /* @__PURE__ */ new Set()
  };
  const place = { text, depth: 0 };
  const result = blocks(input.blocks, "blocks", place, context);
  const anchors = new Set(context.anchors);
  const size = text.size * NOTE_SCALE;
  const notePlace = { text: { ...text, size, spaceAfter: 3 }, depth: 0 };
  const notes = noteList.map((item, index) => {
    const path = `notes[${index}]`;
    const note = fields(item, path, ["label", "size", "blocks"]);
    return {
      label: noteLabels[index],
      size: number(note.size, `${path}.size`, 0.5, MAX_FONT_SIZE, size),
      blocks: blocks(note.blocks, `${path}.blocks`, notePlace, context)
    };
  });
  return {
    blocks: result,
    notes,
    images,
    withoutAlt: [...context.withoutAlt],
    skippedHeadings: skippedHeadings(result, notes),
    missingAnchors: [...context.linked].filter((anchor) => !anchors.has(anchor))
  };
}

export {
  STANDARD_CODE_FAMILY,
  createFontSet,
  counterText,
  TEXT_SIZE,
  HEADING_SIZES,
  wellFormedText,
  countTableColumns,
  readDocument
};
//# sourceMappingURL=chunk-6OBMSOMR.js.map