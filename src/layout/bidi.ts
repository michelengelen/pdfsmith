/**
 * The levels of the Unicode Bidirectional Algorithm (UAX #9) for the text of a block, with
 * `bidi-js`, and the visual order of the runs of a line (rule L2). `bidi-js` has three scans that
 * are quadratic in the length of a paragraph: a sequence of numbers without a strong character
 * before it, and a first-strong isolate. So this module resolves each first-strong isolate in one
 * pass, and it gives `bidi-js` the text in pieces of `HARD_PIECE` code units at most.
 */
import bidiFactory from 'bidi-js';

type Bidi = ReturnType<typeof bidiFactory>;

let engine: Bidi | null = null;

function bidi(): Bidi {
  engine ??= bidiFactory();
  return engine;
}

// The characters of the types R, AL, and AN, and the controls that start right-to-left text.
const RTL = /[\u0590-\u08FF\u200F\u202B\u202E\u2067\uFB1D-\uFDFF\uFE70-\uFEFE]/;

/** Whether a text has a character that makes text from right to left. */
export function hasRTL(text: string): boolean {
  return RTL.test(text);
}

/** A piece is cut between two strong characters of one type after this length. */
const SOFT_PIECE = 512;
/** A piece is cut at this length in each case. */
const HARD_PIECE = 2048;
/** The deepest stack of explicit controls of UAX #9. */
const MAX_DEPTH = 125;

const LRE = 0x202a;
const PDF = 0x202c;
const RLO = 0x202e;
const LRI = 0x2066;
const RLI = 0x2067;
const FSI = 0x2068;
const PDI = 0x2069;
const LINE_FEED = 10;

/** The strong type of a character: 1 for L, 2 for R, 3 for AL, or 0. */
function strongOf(char: string): number {
  switch (bidi().getBidiCharTypeName(char)) {
    case 'L':
      return 1;
    case 'R':
      return 2;
    case 'AL':
      return 3;
    default:
      return 0;
  }
}

/**
 * Replaces each first-strong isolate by a left-to-right or a right-to-left isolate: the direction
 * of the first strong character after it, before its matching isolate end. One pass from the end.
 */
export function resolveIsolates(text: string): string {
  // The first strong type of the text at each open isolate, from the end of the text.
  let frames: number[] = [0];
  let changed: string[] | null = null;
  for (let i = text.length - 1; i >= 0; i -= 1) {
    const code = text.charCodeAt(i);
    if (code === LINE_FEED) {
      frames = [0];
    } else if (code === PDI) {
      frames.push(0);
    } else if (code === LRI || code === RLI || code === FSI) {
      let strong: number;
      if (frames.length > 1) {
        strong = frames.pop()!;
      } else {
        // An isolate without its end runs to the end of the line: an earlier isolate skips it.
        strong = frames[0];
        frames[0] = 0;
      }
      if (code === FSI) {
        changed ??= text.split('');
        changed[i] = strong >= 2 ? '\u2067' : '\u2066';
      }
    } else {
      const strong = code < 0x80 ? asciiStrong(code) : strongOf(text[i]);
      if (strong !== 0) {
        frames[frames.length - 1] = strong;
      }
    }
  }
  return changed === null ? text : changed.join('');
}

/** The levels of a piece of text, with the controls that are open before it as a prefix. */
function piecelevels(
  text: string,
  from: number,
  to: number,
  prefix: string,
  rtl: boolean,
  levels: Uint8Array,
): void {
  const result = bidi().getEmbeddingLevels(prefix + text.slice(from, to), rtl ? 'rtl' : 'ltr');
  levels.set(result.levels.subarray(prefix.length, prefix.length + to - from), from);
}

/** The levels of one line of a block: the text between two forced breaks. */
function lineLevels(text: string, from: number, to: number, rtl: boolean, levels: Uint8Array) {
  if (to - from <= SOFT_PIECE) {
    if (to > from) {
      piecelevels(text, from, to, '', rtl, levels);
    }
    return;
  }
  const paired = pairedSpans(text, from, to);
  // The open explicit controls, and the last strong character, for the prefix of a piece.
  const open: string[] = [];
  let overflow = 0;
  let lastStrong = '';
  let lastType = 0;
  let start = from;
  let prefix = '';
  for (let i = from; i < to; i += 1) {
    const length = i - start;
    const code = text.charCodeAt(i);
    const type = code < 0x80 ? asciiStrong(code) : strongOf(text[i]);
    const low = code >= 0xdc00 && code <= 0xdfff;
    // A soft cut keeps each bracket pair (rule N0) and each isolate in one piece.
    const soft =
      length >= SOFT_PIECE &&
      type !== 0 &&
      type === lastType &&
      paired[i - from] === 0 &&
      !open.some((char) => isIsolate(char.charCodeAt(0)));
    if (!low && (soft || length >= HARD_PIECE)) {
      piecelevels(text, start, i, prefix, rtl, levels);
      // A cut between two strong characters of one type needs no strong character before it.
      prefix = open.join('') + (soft ? '' : lastStrong);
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

/** The deepest stack of brackets of rule BD16. */
const MAX_BRACKETS = 63;

/**
 * For each code unit of a line, the count of the bracket pairs (rule BD16) that hold it and the
 * code unit before it. After a stack of 63 brackets, each later code unit counts as held.
 */
function pairedSpans(text: string, from: number, to: number): Int32Array {
  const engineOf = bidi();
  const counts = new Int32Array(to - from + 1);
  const closers: string[] = [];
  const starts: number[] = [];
  for (let i = from; i < to; i += 1) {
    const char = text[i];
    if (char.charCodeAt(0) < 0x28) {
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

function accumulate(counts: Int32Array): Int32Array {
  for (let i = 1; i < counts.length; i += 1) {
    counts[i] += counts[i - 1];
  }
  return counts;
}

function isIsolate(code: number): boolean {
  return code === LRI || code === RLI || code === FSI;
}

function asciiStrong(code: number): number {
  return (code >= 0x41 && code <= 0x5a) || (code >= 0x61 && code <= 0x7a) ? 1 : 0;
}

/**
 * The embedding level of each code unit of the text of a block. A line feed is a forced break: each
 * line has the base level of the block, as in a browser. The work is linear in the length.
 */
export function bidiLevels(text: string, rtl: boolean): Uint8Array {
  const levels = new Uint8Array(text.length).fill(rtl ? 1 : 0);
  const work = text.includes('\u2068') ? resolveIsolates(text) : text;
  let start = 0;
  for (;;) {
    const end = work.indexOf('\n', start);
    lineLevels(work, start, end === -1 ? work.length : end, rtl, levels);
    if (end === -1) {
      return levels;
    }
    start = end + 1;
  }
}

/** The text with the mirror form of each character that has one, for a run from right to left. */
export function mirrorText(text: string): string {
  let result: string | null = null;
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

/**
 * The visual order of the items of a line from their levels (rule L2): from the highest level to
 * the lowest odd level, each sequence of items at that level or higher turns around.
 */
export function visualOrder(levels: readonly number[]): number[] {
  const order = levels.map((_, index) => index);
  let max = 0;
  let minOdd = Infinity;
  for (const level of levels) {
    max = Math.max(max, level);
    // The lowest odd level: an even level counts as the odd level above it.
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

/** The text in visual order: for a short text such as the marker of a list item. */
export function visualText(text: string, rtl: boolean): string {
  if (!rtl && !hasRTL(text)) {
    return text;
  }
  const levels = bidiLevels(text, rtl);
  const order = visualOrder(Array.from(levels));
  let result = '';
  for (const index of order) {
    const char = text[index];
    result += levels[index] % 2 === 1 ? mirrorText(char) : char;
  }
  return result;
}
