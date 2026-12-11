/* eslint-disable no-console, no-await-in-loop */
// A page that shows the files of each library side by side, for a comparison by eye:
//   node visual.mjs [--scale 1.5]
// The script renders two reports with each library (`compare.mjs`): the report of 3 sections and
// the report `international`, each with the standard fonts and with Roboto. Then pdf.js draws
// each page of each file in Chromium, and the script writes the pictures and `visual/index.html`.
// Open that file in a browser. Build pdfsmith before a run: `pnpm build`.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const here = import.meta.dirname;
const out = path.join(here, 'visual');
const files = path.join(out, 'files');
const pages = path.join(out, 'pages');
const scaleFlag = process.argv.indexOf('--scale');
const SCALE = scaleFlag === -1 ? 1.5 : Number(process.argv[scaleFlag + 1]);

const REPORTS = [
  { key: '3', title: 'Report of 3 sections' },
  { key: 'international', title: 'Text in 9 languages' },
];
const FONTS = [
  { key: 'standard', title: 'Standard fonts' },
  { key: 'roboto', title: 'Roboto' },
];
const LIBRARIES = [
  { key: 'pdfsmith', title: 'pdfsmith' },
  { key: 'pdfmake', title: 'pdfmake' },
  { key: '-react-pdf-renderer', title: '@react-pdf/renderer' },
  { key: 'jspdf-autotable', title: 'jsPDF + autotable' },
  { key: 'chromium-print', title: 'Chromium print' },
];

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(pages, { recursive: true });
console.log('Render the reports with each library.');
execFileSync(
  process.execPath,
  [
    path.join(here, 'compare.mjs'),
    '--sections',
    REPORTS.map((report) => report.key).join(','),
    '--runs',
    '1',
    '--font',
    FONTS.map((font) => font.key).join(','),
    '--out',
    files,
  ],
  { cwd: here, stdio: ['ignore', 'ignore', 'inherit'] },
);

// A server on this machine only: pdf.js loads its worker, its fonts, and the files from it.
const pdfjs = path.dirname(require.resolve('pdfjs-dist/package.json'));
const ROOTS = { '/pdfjs/': pdfjs, '/files/': files };
const TYPES = { '.mjs': 'text/javascript', '.pdf': 'application/pdf', '.html': 'text/html' };
const RENDER_PAGE = `<!doctype html><meta charset="utf-8"><script type="module">
import { getDocument, GlobalWorkerOptions } from '/pdfjs/build/pdf.mjs';
GlobalWorkerOptions.workerSrc = '/pdfjs/build/pdf.worker.mjs';
window.renderFile = async (url, scale) => {
  const file = await getDocument({ url, standardFontDataUrl: '/pdfjs/standard_fonts/' }).promise;
  const pictures = [];
  for (let number = 1; number <= file.numPages; number += 1) {
    const page = await file.getPage(number);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    await page.render({ canvas, canvasContext: canvas.getContext('2d'), viewport }).promise;
    pictures.push(canvas.toDataURL('image/png'));
  }
  return pictures;
};
window.ready = true;
</script>`;
const server = http.createServer((request, response) => {
  const url = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
  if (url === '/render.html') {
    response.writeHead(200, { 'content-type': 'text/html' }).end(RENDER_PAGE);
    return;
  }
  const prefix = Object.keys(ROOTS).find((key) => url.startsWith(key));
  const file = prefix === undefined ? null : path.join(ROOTS[prefix], url.slice(prefix.length));
  // A path with `..` cannot leave the folder of its prefix.
  if (file === null || !file.startsWith(ROOTS[prefix]) || !fs.existsSync(file)) {
    response.writeHead(404).end();
    return;
  }
  response
    .writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' })
    .end(fs.readFileSync(file));
});
await new Promise((resolve) => {
  server.listen(0, '127.0.0.1', resolve);
});
const origin = `http://127.0.0.1:${server.address().port}`;

console.log('Draw each page with pdf.js.');
const browser = await (await import('playwright')).chromium.launch();
const tab = await browser.newPage();
await tab.goto(`${origin}/render.html`);
await tab.waitForFunction('window.ready === true');

/** The pictures of each file, by the key of its report, its font, and its library. */
const results = [];
for (const report of REPORTS) {
  for (const font of FONTS) {
    for (const library of LIBRARIES) {
      const name = `${library.key}-${font.key}-${report.key}`;
      const file = path.join(files, `${name}.pdf`);
      const result = { report: report.key, font: font.key, library: library.key, pages: [] };
      results.push(result);
      if (!fs.existsSync(file)) {
        continue;
      }
      result.file = `files/${name}.pdf`;
      result.kB = Math.round(fs.statSync(file).size / 1024);
      const pictures = await tab.evaluate(
        ([url, scale]) => window.renderFile(url, scale),
        [`/files/${encodeURIComponent(`${name}.pdf`)}`, SCALE],
      );
      pictures.forEach((picture, index) => {
        const target = `pages/${name}-${index + 1}.png`;
        fs.writeFileSync(path.join(out, target), Buffer.from(picture.split(',')[1], 'base64'));
        result.pages.push(target);
      });
    }
  }
}
await browser.close();
server.close();

const escape = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const options = (list) =>
  list.map((item) => `<option value="${item.key}">${escape(item.title)}</option>`).join('');
const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>The files of each library, side by side</title>
<style>
  :root { color-scheme: light dark; --line: #8884; --page: #8882; }
  body { margin: 0; font: 14px/1.4 system-ui, sans-serif; }
  header { position: sticky; top: 0; z-index: 1; display: flex; flex-wrap: wrap; gap: 12px 20px;
    align-items: center; padding: 10px 16px; background: Canvas; border-bottom: 1px solid var(--line); }
  h1 { font-size: 16px; margin: 0 auto 0 0; }
  label { display: flex; gap: 6px; align-items: center; }
  select, input { font: inherit; }
  main { display: grid; grid-auto-flow: column; grid-auto-columns: var(--width, 380px); gap: 16px;
    padding: 16px; overflow-x: auto; align-items: start; }
  section h2 { font-size: 15px; margin: 0; }
  section p { margin: 2px 0 10px; color: GrayText; }
  section img { display: block; width: 100%; height: auto; margin-bottom: 12px; background: #fff;
    box-shadow: 0 0 0 1px var(--line), 0 2px 8px var(--page); }
  .none { padding: 24px 12px; border: 1px dashed var(--line); color: GrayText; }
</style>
</head>
<body>
<header>
  <h1>The files of each library, side by side</h1>
  <label>Report <select id="report">${options(REPORTS)}</select></label>
  <label>Font <select id="font">${options(FONTS)}</select></label>
  <label>Width <input id="width" type="range" min="220" max="900" value="380"></label>
</header>
<main id="grid"></main>
<script>
const LIBRARIES = ${JSON.stringify(LIBRARIES)};
const RESULTS = ${JSON.stringify(results)};
const grid = document.getElementById('grid');
const report = document.getElementById('report');
const font = document.getElementById('font');
const width = document.getElementById('width');
function show() {
  grid.replaceChildren();
  for (const library of LIBRARIES) {
    const result = RESULTS.find(
      (item) => item.report === report.value && item.font === font.value && item.library === library.key,
    );
    const section = document.createElement('section');
    const title = document.createElement('h2');
    title.textContent = library.title;
    const facts = document.createElement('p');
    section.append(title, facts);
    if (result.file === undefined) {
      facts.textContent = 'No file';
      const none = document.createElement('div');
      none.className = 'none';
      none.textContent = 'The library gave no file for this report.';
      section.append(none);
    } else {
      const link = document.createElement('a');
      link.href = result.file;
      link.target = '_blank';
      link.textContent = 'Open the PDF file';
      facts.append(result.pages.length + (result.pages.length === 1 ? ' page, ' : ' pages, ') + result.kB + ' kB. ', link);
      result.pages.forEach((source, index) => {
        const picture = document.createElement('img');
        picture.src = source;
        picture.loading = 'lazy';
        picture.alt = library.title + ', page ' + (index + 1);
        const frame = document.createElement('a');
        frame.href = source;
        frame.target = '_blank';
        frame.append(picture);
        section.append(frame);
      });
    }
    grid.append(section);
  }
}
report.addEventListener('change', show);
font.addEventListener('change', show);
width.addEventListener('input', () => grid.style.setProperty('--width', width.value + 'px'));
show();
</script>
</body>
</html>
`;
fs.writeFileSync(path.join(out, 'index.html'), html);
console.log(`Open this file in a browser:\n${path.join(out, 'index.html')}`);
