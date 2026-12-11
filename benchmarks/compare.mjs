/* eslint-disable no-console, no-await-in-loop */
// The comparison of pdfsmith with other PDF libraries. Each library makes the same report.
//
//   node compare.mjs [--sections 3,60,international] [--runs 5] [--font standard,roboto]
//     [--out <folder>] [--conformance]
//     [--json <file>]
//
// The table has the median time of the runs after one run without a measure, the size of the
// file, the number of pages, and the tags of the file. With the font `standard`, each library
// uses the standard font Helvetica, so no library embeds a font. With the font `roboto`, each
// library embeds the Roboto files of the pdfmake package. Build pdfsmith before a run:
// `pnpm build`.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { performance } from 'node:perf_hooks';
import React from 'react';
import { makeInternationalReport, makeReport } from './content.mjs';
import { pdfsmithBlocks } from './pdfsmithBlocks.mjs';

const require = createRequire(import.meta.url);

/** The Roboto files of the pdfmake package: regular, bold, italic, and bold italic. */
const ROBOTO = require('pdfmake/fonts/Roboto').Roboto;
const robotoBytes = (face) => new Uint8Array(fs.readFileSync(ROBOTO[face]));

function argument(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? fallback : process.argv[index + 1];
}

// The value `international` gives the report with text in more languages.
const SECTIONS = argument('sections', '3,60')
  .split(',')
  .map((value) => (value === 'international' ? value : Number(value)));
const RUNS = Number(argument('runs', '5'));
const FONTS = argument('font', 'standard,roboto').split(',');
const OUT = argument('out', null);
const JSON_FILE = argument('json', null);
// With `--conformance`, pdfsmith writes the identifier of PDF/UA-1 into its file.
const CONFORMANCE = process.argv.includes('--conformance');

// ---------------------------------------------------------------------------------------------
// pdfsmith

async function pdfsmith(report, font) {
  const { renderPDFBytes } = await import('../dist/index.js');
  return renderPDFBytes(
    { title: report.title, lang: 'en', blocks: pdfsmithBlocks(report) },
    {
      pageSize: 'a4',
      margin: '20mm',
      conformance: CONFORMANCE ? 'pdf-ua-1' : undefined,
      footer: (page) => `${page.pageNumber} / ${page.pageCount}`,
      fonts:
        font === 'roboto'
          ? [
              { family: 'Roboto', data: robotoBytes('normal') },
              { family: 'Roboto', weight: 'bold', data: robotoBytes('bold') },
              { family: 'Roboto', style: 'italic', data: robotoBytes('italics') },
            ]
          : undefined,
    },
  );
}

// ---------------------------------------------------------------------------------------------
// pdfmake

async function pdfmake(report, font) {
  const library = require('pdfmake');
  library.setFonts(
    font === 'roboto'
      ? require('pdfmake/fonts/Roboto')
      : require('pdfmake/standard-fonts/Helvetica'),
  );
  const content = [{ text: report.title, fontSize: 22, bold: true, margin: [0, 0, 0, 8] }];
  for (const section of report.sections) {
    content.push({ text: section.heading, fontSize: 16, bold: true, margin: [0, 8, 0, 8] });
    for (const parts of section.paragraphs) {
      content.push({
        margin: [0, 0, 0, 8],
        text: parts.map((part) => ({
          text: part.text,
          bold: part.bold === true,
          italics: part.italic === true,
          ...(part.link === undefined
            ? {}
            : { link: part.link, color: '#0B57D0', decoration: 'underline' }),
        })),
      });
    }
    content.push({ ul: section.list, margin: [0, 0, 0, 8] });
    content.push({
      margin: [0, 4, 0, 12],
      fontSize: 10,
      table: {
        headerRows: 1,
        widths: ['*', '*', '*', '*'],
        body: [
          section.table.head.map((value) => ({ text: value, bold: true, fillColor: '#EEEEEE' })),
          ...section.table.rows,
        ],
      },
    });
  }
  const file = library.createPdf({
    info: { title: report.title },
    language: 'en',
    tagged: true,
    displayTitle: true,
    pageSize: 'A4',
    pageMargins: 56.7,
    defaultStyle: {
      font: font === 'roboto' ? 'Roboto' : 'Helvetica',
      fontSize: 11,
      lineHeight: 1.4,
    },
    footer: (page, count) => ({ text: `${page} / ${count}`, alignment: 'center' }),
    content,
  });
  return new Uint8Array(await file.getBuffer());
}

// ---------------------------------------------------------------------------------------------
// @react-pdf/renderer

let robotoRegistered = false;

async function reactPdf(report, font) {
  const { Document, Font, Page, Text, View, Link, renderToBuffer } =
    await import('@react-pdf/renderer');
  const h = React.createElement;
  if (font === 'roboto' && !robotoRegistered) {
    robotoRegistered = true;
    Font.register({
      family: 'Roboto',
      fonts: [
        { src: ROBOTO.normal },
        { src: ROBOTO.bold, fontWeight: 'bold' },
        { src: ROBOTO.italics, fontStyle: 'italic' },
      ],
    });
  }
  // The style of a face: a standard font has a family for each face.
  const face = (bold, italic) => {
    if (font === 'roboto') {
      return {
        fontFamily: 'Roboto',
        fontWeight: bold ? 'bold' : 'normal',
        fontStyle: italic ? 'italic' : 'normal',
      };
    }
    if (bold) {
      return { fontFamily: 'Helvetica-Bold' };
    }
    return { fontFamily: italic ? 'Helvetica-Oblique' : 'Helvetica' };
  };
  const children = [
    h(Text, { key: 'title', style: { fontSize: 22, marginBottom: 8 } }, report.title),
  ];
  report.sections.forEach((section, index) => {
    children.push(
      h(
        Text,
        {
          key: `h${index}`,
          minPresenceAhead: 40,
          style: { fontSize: 16, marginTop: 8, marginBottom: 8, ...face(true, false) },
        },
        section.heading,
      ),
    );
    section.paragraphs.forEach((parts, paragraph) => {
      children.push(
        h(
          Text,
          { key: `p${index}-${paragraph}`, style: { marginBottom: 8 } },
          parts.map((part, key) => {
            if (part.link !== undefined) {
              return h(Link, { key, src: part.link }, part.text);
            }
            return h(
              Text,
              { key, style: face(part.bold === true, part.italic === true) },
              part.text,
            );
          }),
        ),
      );
    });
    children.push(
      h(
        View,
        { key: `l${index}`, style: { marginBottom: 8 } },
        section.list.map((item, key) => h(Text, { key, style: { marginBottom: 2 } }, `• ${item}`)),
      ),
    );
    const row = (values, key, header) =>
      h(
        View,
        {
          key,
          wrap: false,
          style: { flexDirection: 'row', backgroundColor: header ? '#EEEEEE' : undefined },
        },
        values.map((value, column) =>
          h(
            Text,
            {
              key: column,
              style: {
                flex: 1,
                fontSize: 10,
                padding: 3,
                borderWidth: 0.5,
                borderColor: '#999999',
                ...face(header, false),
              },
            },
            value,
          ),
        ),
      );
    children.push(
      h(View, { key: `t${index}`, style: { marginTop: 4, marginBottom: 12 } }, [
        row(section.table.head, 'head', true),
        ...section.table.rows.map((values, key) => row(values, key, false)),
      ]),
    );
  });
  const footer = h(Text, {
    key: 'footer',
    fixed: true,
    style: { position: 'absolute', bottom: 24, left: 0, right: 0, textAlign: 'center' },
    render: ({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`,
  });
  const document = h(
    Document,
    { title: report.title, language: 'en' },
    h(
      Page,
      {
        size: 'A4',
        style: { padding: 56.7, fontSize: 11, lineHeight: 1.4, ...face(false, false) },
      },
      [...children, footer],
    ),
  );
  return new Uint8Array(await renderToBuffer(document));
}

// ---------------------------------------------------------------------------------------------
// jsPDF with jspdf-autotable. jsPDF has no text with more than one style in a paragraph, so each
// paragraph is plain text.

async function jspdf(report, font) {
  const { jsPDF: JsPDF } = await import('jspdf');
  const { autoTable } = await import('jspdf-autotable');
  const file = new JsPDF({ unit: 'pt', format: 'a4' });
  const family = font === 'roboto' ? 'Roboto' : 'helvetica';
  if (font === 'roboto') {
    for (const [style, name] of [
      ['normal', 'normal'],
      ['bold', 'bold'],
    ]) {
      file.addFileToVFS(`Roboto-${style}.ttf`, fs.readFileSync(ROBOTO[name]).toString('base64'));
      file.addFont(`Roboto-${style}.ttf`, 'Roboto', style);
    }
  }
  const margin = 56.7;
  const width = file.internal.pageSize.getWidth() - 2 * margin;
  const bottom = file.internal.pageSize.getHeight() - margin;
  let y = margin;
  const write = (value, size, style, after) => {
    file.setFont(family, style);
    file.setFontSize(size);
    for (const line of file.splitTextToSize(value, width)) {
      if (y + size * 1.4 > bottom) {
        file.addPage();
        y = margin;
      }
      y += size * 1.4;
      file.text(line, margin, y - size * 0.4);
    }
    y += after;
  };
  write(report.title, 22, 'bold', 8);
  for (const section of report.sections) {
    y += 8;
    write(section.heading, 16, 'bold', 8);
    for (const parts of section.paragraphs) {
      write(parts.map((part) => part.text).join(''), 11, 'normal', 8);
    }
    for (const item of section.list) {
      write(`• ${item}`, 11, 'normal', 2);
    }
    autoTable(file, {
      startY: y + 4,
      margin: { left: margin, right: margin, top: margin, bottom: margin },
      head: [section.table.head],
      body: section.table.rows,
      styles: { font: family, fontSize: 10, cellPadding: 3, lineWidth: 0.5, lineColor: '#999999' },
      headStyles: { fillColor: '#EEEEEE', textColor: '#000000' },
      theme: 'grid',
    });
    y = file.lastAutoTable.finalY + 12;
  }
  const count = file.getNumberOfPages();
  for (let page = 1; page <= count; page += 1) {
    file.setPage(page);
    file.setFont(family, 'normal');
    file.setFontSize(11);
    file.text(`${page} / ${count}`, file.internal.pageSize.getWidth() / 2, bottom + 28, {
      align: 'center',
    });
  }
  file.setProperties({ title: report.title });
  file.setLanguage('en');
  return new Uint8Array(file.output('arraybuffer'));
}

// ---------------------------------------------------------------------------------------------
// The print of Chromium, with Playwright. The time has no start of the browser.

let browser = null;

function escapeHtml(value) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

const robotoUrl = (face) =>
  `data:font/ttf;base64,${fs.readFileSync(ROBOTO[face]).toString('base64')}`;

async function chromium(report, font) {
  if (browser === null) {
    browser = await (await import('playwright')).chromium.launch();
  }
  const parts = [
    '<!doctype html><html lang="en"><head><meta charset="utf-8">',
    `<title>${escapeHtml(report.title)}</title><style>`,
    font === 'roboto'
      ? `@font-face{font-family:Roboto;src:url(${robotoUrl('normal')})}` +
        `@font-face{font-family:Roboto;font-weight:bold;src:url(${robotoUrl('bold')})}` +
        `@font-face{font-family:Roboto;font-style:italic;src:url(${robotoUrl('italics')})}`
      : '',
    `body{font:11pt/1.4 ${font === 'roboto' ? 'Roboto' : 'Helvetica,Arial,sans-serif'};margin:0}`,
    'h1{font-size:22pt;margin:0 0 8pt}',
    'h2{font-size:16pt;margin:8pt 0;break-after:avoid}p{margin:0 0 8pt}ul{margin:0 0 8pt}',
    'table{border-collapse:collapse;width:100%;margin:4pt 0 12pt;font-size:10pt}',
    'td,th{border:.5pt solid #999;padding:3pt;text-align:left}th{background:#eee}',
    `</style></head><body><h1>${escapeHtml(report.title)}</h1>`,
  ];
  for (const section of report.sections) {
    parts.push(`<h2>${escapeHtml(section.heading)}</h2>`);
    for (const paragraph of section.paragraphs) {
      parts.push('<p>');
      for (const part of paragraph) {
        const value = escapeHtml(part.text);
        if (part.link !== undefined) {
          parts.push(`<a href="${part.link}">${value}</a>`);
        } else if (part.bold) {
          parts.push(`<b>${value}</b>`);
        } else if (part.italic) {
          parts.push(`<i>${value}</i>`);
        } else {
          parts.push(value);
        }
      }
      parts.push('</p>');
    }
    parts.push(`<ul>${section.list.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>`);
    parts.push(
      `<table><thead><tr>${section.table.head.map((value) => `<th>${value}</th>`).join('')}</tr></thead><tbody>`,
    );
    for (const row of section.table.rows) {
      parts.push(`<tr>${row.map((value) => `<td>${escapeHtml(value)}</td>`).join('')}</tr>`);
    }
    parts.push('</tbody></table>');
  }
  parts.push('</body></html>');
  const page = await browser.newPage();
  try {
    await page.setContent(parts.join(''));
    await page.evaluate(() => document.fonts.ready);
    return new Uint8Array(
      await page.pdf({
        format: 'A4',
        margin: { top: '20mm', right: '20mm', bottom: '20mm', left: '20mm' },
        tagged: true,
        outline: true,
        displayHeaderFooter: true,
        headerTemplate: '<span></span>',
        footerTemplate:
          '<div style="font-size:11pt;width:100%;text-align:center"><span class="pageNumber"></span> / <span class="totalPages"></span></div>',
      }),
    );
  } finally {
    await page.close();
  }
}

// ---------------------------------------------------------------------------------------------
// The measures

const LIBRARIES = [
  ['pdfsmith', pdfsmith],
  ['pdfmake', pdfmake],
  ['@react-pdf/renderer', reactPdf],
  ['jsPDF + autotable', jspdf],
  ['Chromium print', chromium],
];

/** The facts of a file that the text of its objects shows. */
function inspect(bytes) {
  let text = Buffer.from(bytes).toString('latin1');
  // The objects of each object stream: a file of PDF 1.5 can keep its dictionaries there.
  for (const match of text.matchAll(/\/Type\s*\/ObjStm/g)) {
    const start = text.indexOf('stream', match.index) + 6;
    const from = start + (text[start] === '\r' ? 2 : 1);
    const to = text.indexOf('endstream', from);
    try {
      text += zlib.inflateSync(Buffer.from(bytes.subarray(from, to))).toString('latin1');
    } catch {
      // Not a deflate stream: the count has only the objects outside the stream.
    }
  }
  const count = (pattern) => (text.match(pattern) ?? []).length;
  return {
    bytes: bytes.length,
    pages: count(/\/Type\s*\/Page(?![A-Za-z])/g),
    structure: text.includes('/StructTreeRoot'),
    headings: count(/\/S\s*\/H[1-6]?(?![A-Za-z])/g),
    paragraphs: count(/\/S\s*\/P(?![A-Za-z])/g),
    tables: count(/\/S\s*\/Table(?![A-Za-z])/g),
    headerCells: count(/\/S\s*\/TH(?![A-Za-z])/g),
    lists: count(/\/S\s*\/L(?![A-Za-z])/g),
    links: count(/\/S\s*\/Link(?![A-Za-z])/g),
    language: /\/Lang\s*\(/.test(text),
    outline: text.includes('/Outlines'),
  };
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

const results = [];
for (const font of FONTS) {
  for (const sections of SECTIONS) {
    const report = sections === 'international' ? makeInternationalReport() : makeReport(sections);
    for (const [name, render] of LIBRARIES) {
      let bytes;
      let error = null;
      const times = [];
      // The CPU time of this process. It moves less with the load of the machine than the
      // wall time. It has no sense for Chromium, which renders in another process.
      const cpu = [];
      try {
        // Each run gets its own copy: pdfmake changes the data of its input.
        bytes = await render(structuredClone(report), font);
        for (let index = 0; index < RUNS; index += 1) {
          const copy = structuredClone(report);
          const usage = process.cpuUsage();
          const start = performance.now();
          bytes = await render(copy, font);
          times.push(performance.now() - start);
          const used = process.cpuUsage(usage);
          cpu.push((used.user + used.system) / 1000);
        }
      } catch (failure) {
        error = String(failure?.message ?? failure).slice(0, 200);
      }
      if (error !== null) {
        results.push({ font, sections, name, error });
        continue;
      }
      if (OUT !== null) {
        fs.mkdirSync(OUT, { recursive: true });
        const file = `${name.replace(/[^a-z]+/gi, '-').toLowerCase()}-${font}-${sections}.pdf`;
        fs.writeFileSync(path.join(OUT, file), bytes);
      }
      results.push({
        font,
        sections,
        name,
        ms: median(times),
        fastest: Math.min(...times),
        cpu: name.startsWith('Chromium') ? null : median(cpu),
        ...inspect(bytes),
      });
    }
  }
}
await browser?.close();

const yes = (value) => (value ? 'yes' : 'no');
for (const font of FONTS) {
  for (const sections of SECTIONS) {
    const rows = results.filter((result) => result.font === font && result.sections === sections);
    console.log(
      `\nFont ${font}, ${sections} sections, median of ${RUNS} runs, Node ${process.version}`,
    );
    console.table(
      rows
        .filter((result) => result.error === undefined)
        .map((result) => ({
          library: result.name,
          ms: Math.round(result.ms),
          'fastest ms': Math.round(result.fastest),
          'CPU ms': result.cpu === null ? '-' : Math.round(result.cpu),
          kB: Math.round(result.bytes / 1024),
          pages: result.pages,
          'structure tree': yes(result.structure),
          H: result.headings,
          P: result.paragraphs,
          Table: result.tables,
          TH: result.headerCells,
          L: result.lists,
          Link: result.links,
          language: yes(result.language),
          outline: yes(result.outline),
        })),
    );
    for (const result of rows.filter((row) => row.error !== undefined)) {
      console.log(`${result.name}: no file. ${result.error}`);
    }
  }
}
if (JSON_FILE !== null) {
  fs.writeFileSync(JSON_FILE, `${JSON.stringify(results, null, 2)}\n`);
}
