/* eslint-disable no-console, no-await-in-loop -- A script that prints its result, one file at a time. */
// Validates files of pdfsmith with veraPDF, the reference validator of PDF/UA-1:
//   pnpm build && VERAPDF_JAR=/path/greenfield-apps.jar pnpm validate:pdfua
// The script makes each sample of `pdfuaSamples.mjs` with the option `conformance`, and veraPDF
// checks each file with the profile `ua1`. A sample that breaks a rule must stop the render.
//
// The environment:
// - VERAPDF_JAR: the file `greenfield-apps-<version>.jar` of veraPDF, from Maven Central
//   (`org.verapdf.apps:greenfield-apps`). Without it, the script makes the files and stops.
// - JAVA: the command of Java. The default is `java`.
// - PDFUA_FONT: a TrueType or OpenType file for the text. The default is a font of the system.
// - PDFUA_OUT: the folder for the files. The default is a folder in the temporary folder.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { renderPDFBytes } from '../dist/index.js';
import { makePNG } from '../dist/testing.js';
import { pdfuaSamples } from './pdfuaSamples.mjs';

/** The font files of a family of the system: regular, bold, italic, and bold italic. */
const SYSTEM_FONTS = [
  [
    '/System/Library/Fonts/Supplemental/',
    'Arial.ttf',
    'Arial Bold.ttf',
    'Arial Italic.ttf',
    'Arial Bold Italic.ttf',
  ],
  [
    '/usr/share/fonts/truetype/dejavu/',
    'DejaVuSans.ttf',
    'DejaVuSans-Bold.ttf',
    'DejaVuSans-Oblique.ttf',
    'DejaVuSans-BoldOblique.ttf',
  ],
  [
    '/usr/share/fonts/truetype/liberation/',
    'LiberationSans-Regular.ttf',
    'LiberationSans-Bold.ttf',
    'LiberationSans-Italic.ttf',
    'LiberationSans-BoldItalic.ttf',
  ],
  ['C:\\Windows\\Fonts\\', 'arial.ttf', 'arialbd.ttf', 'ariali.ttf', 'arialbi.ttf'],
];

function findFonts() {
  const read = (file) => new Uint8Array(fs.readFileSync(file));
  const own = process.env.PDFUA_FONT;
  if (own) {
    return { from: own, fonts: [{ family: 'Sample', data: read(own) }] };
  }
  for (const [folder, regular, bold, italic, boldItalic] of SYSTEM_FONTS) {
    if (fs.existsSync(folder + regular)) {
      const face = (file, weight, style) =>
        fs.existsSync(folder + file)
          ? [{ family: 'Sample', weight, style, data: read(folder + file) }]
          : [];
      return {
        from: folder + regular,
        fonts: [
          ...face(regular, 'normal', 'normal'),
          ...face(bold, 'bold', 'normal'),
          ...face(italic, 'normal', 'italic'),
          ...face(boldItalic, 'bold', 'italic'),
        ],
      };
    }
  }
  return null;
}

const found = findFonts();
if (found === null) {
  console.error(
    'No font file. A file of PDF/UA-1 holds its fonts. Set PDFUA_FONT to a .ttf or .otf file.',
  );
  process.exit(2);
}
const out = process.env.PDFUA_OUT ?? fs.mkdtempSync(path.join(os.tmpdir(), 'pdfsmith-pdfua-'));
fs.mkdirSync(out, { recursive: true });
const png = await makePNG(40, 30);
const options = {
  fonts: found.fonts,
  font: 'Sample',
  codeFont: 'Sample',
  conformance: 'pdf-ua-1',
  resolveImage: () => png,
  header: ({ headings }) => ({ start: headings[0], end: 'pdfsmith' }),
  footer: ({ pageNumber, pageCount }) => `Page ${pageNumber} of ${pageCount}`,
};
console.log(`Font: ${found.from}`);
console.log(`Files: ${out}`);

let failed = 0;
const files = [];
for (const sample of pdfuaSamples()) {
  let message = null;
  try {
    const bytes = await renderPDFBytes(sample.input, { ...options, ...sample.options });
    const file = path.join(out, `${sample.name}.pdf`);
    fs.writeFileSync(file, bytes);
    if (sample.refused === undefined) {
      files.push(file);
    }
  } catch (error) {
    message = String(error?.message ?? error);
  }
  if (sample.refused !== undefined) {
    const right = message !== null && message.includes(sample.refused);
    console.log(`${right ? 'REFUSED' : 'NOT REFUSED'} ${sample.name}`);
    if (!right) {
      failed += 1;
      console.log(`    ${message ?? 'The render made a file.'}`);
    }
  } else if (message !== null) {
    failed += 1;
    console.log(`ERROR ${sample.name}\n    ${message}`);
  }
}

const jar = process.env.VERAPDF_JAR;
if (!jar) {
  console.log(`\n${files.length} files are ready. Set VERAPDF_JAR to validate them.`);
  process.exit(failed > 0 ? 1 : 0);
}
const run = spawnSync(
  process.env.JAVA ?? 'java',
  [
    '-cp',
    jar,
    'org.verapdf.apps.GreenfieldCliWrapper',
    '--flavour',
    'ua1',
    '--format',
    'json',
    ...files,
  ],
  { encoding: 'utf8', maxBuffer: 2 ** 30 },
);
if (run.error || !run.stdout) {
  console.error(`veraPDF did not run: ${run.error?.message ?? run.stderr}`);
  process.exit(2);
}
const jobs = JSON.parse(run.stdout).report.jobs;
const checked = new Set();
for (const job of jobs) {
  const name = path.basename(job.itemDetails.name);
  checked.add(name);
  const results = [job.validationResult ?? []].flat();
  if (results.length === 0) {
    failed += 1;
    console.log(`NO RESULT ${name}`);
  }
  for (const result of results) {
    const { details } = result;
    console.log(
      `${result.compliant ? 'PASS' : 'FAIL'} ${name}: ${details.passedChecks} checks passed, ${details.failedChecks} failed`,
    );
    if (!result.compliant) {
      failed += 1;
      for (const rule of details.ruleSummaries ?? []) {
        if (rule.ruleStatus === 'FAILED') {
          console.log(
            `    ${rule.clause} test ${rule.testNumber}, ${rule.failedChecks} times: ${rule.description}`,
          );
          const context = rule.checks?.[0]?.context;
          if (context) {
            console.log(`        ${context}`);
          }
        }
      }
    }
  }
}
for (const file of files) {
  if (!checked.has(path.basename(file))) {
    failed += 1;
    console.log(`NOT CHECKED ${path.basename(file)}`);
  }
}
console.log(
  failed > 0
    ? `\n${failed} problems.`
    : `\nEach of the ${files.length} files is a valid file of PDF/UA-1.`,
);
process.exit(failed > 0 ? 1 : 0);
