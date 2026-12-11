/* eslint-disable no-console, no-await-in-loop */
// Reads PDF files with pdf.js, a reader that does not come from pdfsmith:
//   node validate.mjs <file.pdf> [...]
// For each file, it prints the number of pages, the characters of the text, the items of the
// outline, the nodes of the structure tree by their role, and each warning of the reader.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { getDocument, VerbosityLevel } from 'pdfjs-dist/legacy/build/pdf.mjs';

// The metrics of the standard fonts of PDF, for a file that embeds no font.
const STANDARD_FONTS = `${path.join(
  path.dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json')),
  'standard_fonts',
)}/`;

let failed = false;
for (const file of process.argv.slice(2)) {
  const warnings = [];
  const warn = console.warn;
  const log = console.log;
  console.warn = (...parts) => warnings.push(parts.join(' '));
  console.log = (...parts) => warnings.push(parts.join(' '));
  try {
    const document = await getDocument({
      data: new Uint8Array(fs.readFileSync(file)),
      verbosity: VerbosityLevel.WARNINGS,
      standardFontDataUrl: STANDARD_FONTS,
    }).promise;
    let characters = 0;
    const roles = new Map();
    const count = (node) => {
      if (node.role !== undefined) {
        roles.set(node.role, (roles.get(node.role) ?? 0) + 1);
      }
      for (const child of node.children ?? []) {
        count(child);
      }
    };
    let first = '';
    for (let number = 1; number <= document.numPages; number += 1) {
      const page = await document.getPage(number);
      const text = await page.getTextContent();
      const value = text.items.map((item) => item.str).join(' ');
      characters += value.length;
      if (number === 1) {
        first = value.slice(0, 90);
      }
      const tree = await page.getStructTree();
      if (tree !== null) {
        count(tree);
      }
    }
    const outline = (await document.getOutline()) ?? [];
    const metadata = await document.getMetadata();
    console.log = log;
    log(`${file}`);
    log(`  pages ${document.numPages}, characters ${characters}, outline items ${outline.length}`);
    log(`  title "${metadata.info.Title ?? ''}", language ${metadata.info.Language ?? 'none'}`);
    log(`  text: ${first}`);
    log(`  roles: ${[...roles.entries()].map(([role, n]) => `${role} ${n}`).join(', ')}`);
    log(
      `  warnings: ${warnings.length}${warnings.length > 0 ? `\n    ${warnings.slice(0, 5).join('\n    ')}` : ''}`,
    );
    failed ||= warnings.length > 0;
  } catch (error) {
    console.log = log;
    log(`${file}\n  not readable: ${error?.message ?? error}`);
    failed = true;
  } finally {
    console.warn = warn;
    console.log = log;
  }
}
process.exitCode = failed ? 1 : 0;
