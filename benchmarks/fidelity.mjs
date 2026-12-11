/* eslint-disable no-console, no-await-in-loop */
// The check of the text in a file. pdf.js, a reader that does not come from pdfsmith, reads the
// text of each file. The script compares the words with the words of the report:
//   node fidelity.mjs --sections 3 files/*-roboto-3.pdf
//   node fidelity.mjs --sections international files/*-international.pdf
// "In order" is the share of the words of the report that the file has in the reading order.
// It is the longest common sequence of the two word lists. A word that a library adds, for
// example a page number, does not change the share.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { getDocument, VerbosityLevel } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { makeInternationalReport, makeReport, wordsOfReport } from './content.mjs';

const STANDARD_FONTS = `${path.join(
  path.dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json')),
  'standard_fonts',
)}/`;

const flag = process.argv.indexOf('--sections');
const sections = flag === -1 ? '3' : process.argv[flag + 1];
const files = process.argv.slice(2).filter((value, index, all) => {
  return value !== '--sections' && all[index - 1] !== '--sections';
});
const source = wordsOfReport(
  sections === 'international' ? makeInternationalReport() : makeReport(Number(sections)),
);

/** The words of a file, in the order of its content. */
async function wordsOfFile(file) {
  const log = console.log;
  const warn = console.warn;
  console.log = () => {};
  console.warn = () => {};
  try {
    const document = await getDocument({
      data: new Uint8Array(fs.readFileSync(file)),
      verbosity: VerbosityLevel.ERRORS,
      standardFontDataUrl: STANDARD_FONTS,
    }).promise;
    let text = '';
    for (let number = 1; number <= document.numPages; number += 1) {
      const content = await (await document.getPage(number)).getTextContent();
      for (const item of content.items) {
        text += item.str + (item.hasEOL ? ' ' : '');
      }
      text += ' ';
    }
    return text.normalize('NFC').split(/\s+/).filter(Boolean);
  } finally {
    console.log = log;
    console.warn = warn;
  }
}

/** The length of the longest common sequence of two word lists. */
function commonLength(a, b) {
  let previous = new Uint32Array(b.length + 1);
  let current = new Uint32Array(b.length + 1);
  for (let i = 1; i <= a.length; i += 1) {
    for (let j = 1; j <= b.length; j += 1) {
      current[j] =
        a[i - 1] === b[j - 1] ? previous[j - 1] + 1 : Math.max(previous[j], current[j - 1]);
    }
    [previous, current] = [current, previous];
  }
  return previous[b.length];
}

/** The words of `a` that `b` does not have, with the count of each word. */
function missingWords(a, b) {
  const counts = new Map();
  for (const word of b) {
    counts.set(word, (counts.get(word) ?? 0) + 1);
  }
  const missing = [];
  for (const word of a) {
    const count = counts.get(word) ?? 0;
    if (count === 0) {
      missing.push(word);
    } else {
      counts.set(word, count - 1);
    }
  }
  return missing;
}

const rows = [];
for (const file of files) {
  try {
    const words = await wordsOfFile(file);
    const common = commonLength(source, words);
    const missing = missingWords(source, words);
    rows.push({
      file: path.basename(file),
      'words of the report': source.length,
      'in order': common,
      percent: Number(((100 * common) / source.length).toFixed(2)),
      'not in the file': missing.length,
      examples: [...new Set(missing)].slice(0, 6).join(' '),
    });
  } catch (error) {
    rows.push({ file: path.basename(file), examples: `not readable: ${error?.message ?? error}` });
  }
}
console.table(rows);
