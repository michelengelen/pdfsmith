/* eslint-disable no-console, no-await-in-loop */
// Renders the report of the comparison with pdfsmith only, for a CPU profile:
//   node --cpu-prof --cpu-prof-dir=<folder> profile.mjs [sections] [runs] [standard|roboto]
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { performance } from 'node:perf_hooks';
import { makeReport } from './content.mjs';
import { pdfsmithBlocks } from './pdfsmithBlocks.mjs';
import { renderPDFBytes } from '../dist/index.js';

const sections = Number(process.argv[2] ?? 60);
const runs = Number(process.argv[3] ?? 5);
const report = makeReport(sections);
const ROBOTO = createRequire(import.meta.url)('pdfmake/fonts/Roboto').Roboto;
const bytesOf = (face) => new Uint8Array(fs.readFileSync(ROBOTO[face]));
const fonts =
  process.argv[4] === 'roboto'
    ? [
        { family: 'Roboto', data: bytesOf('normal') },
        { family: 'Roboto', weight: 'bold', data: bytesOf('bold') },
        { family: 'Roboto', style: 'italic', data: bytesOf('italics') },
      ]
    : undefined;
for (let index = 0; index < runs; index += 1) {
  const start = performance.now();
  const bytes = await renderPDFBytes(
    { title: report.title, lang: 'en', blocks: pdfsmithBlocks(report) },
    {
      pageSize: 'a4',
      margin: '20mm',
      footer: (page) => `${page.pageNumber} / ${page.pageCount}`,
      fonts,
    },
  );
  console.log(`${Math.round(performance.now() - start)} ms, ${bytes.length} bytes`);
}
