/**
 * The import graph of the package. The test reads the import
 * statements of each source file and fails for an import that the rules of the layers forbid, and
 * for a module of Node. It reads the files with the file system of Node.
 */
import { describe, expect, it } from 'vitest';
import { isNodeProject } from '../test/environment';

interface NodeModules {
  readonly fs: {
    readdirSync(path: string, options: { recursive: true }): string[];
    readFileSync(path: string, encoding: 'utf8'): string;
  };
  readonly path: { dirname(path: string): string; resolve(...paths: string[]): string };
  readonly url: { fileURLToPath(url: URL): string };
}

/** Loads the Node.js modules. The names are values, so a browser build does not resolve them. */
async function nodeModules(): Promise<NodeModules> {
  const [fs, path, url] = await Promise.all(
    ['node:fs', 'node:path', 'node:url'].map((name) => import(/* @vite-ignore */ name)),
  );
  return { fs, path, url };
}

// Each import, export, side-effect import, dynamic import, and `require` call, with `type`.
const IMPORT =
  /(?:^|\n)\s*(import|export)(\s+type\b)?(?:[^'";]*?\bfrom)?\s*['"]([^'"]+)['"]|\bimport\(\s*['"]([^'"]+)['"]\s*\)|\brequire\(\s*['"]([^'"]+)['"]\s*\)/g;

const NODE_MODULES = new Set([
  'assert',
  'buffer',
  'child_process',
  'crypto',
  'events',
  'fs',
  'http',
  'https',
  'module',
  'net',
  'os',
  'path',
  'process',
  'stream',
  'url',
  'util',
  'worker_threads',
  'zlib',
]);

interface ImportOf {
  readonly specifier: string;
  readonly typeOnly: boolean;
}

/** The imports of a source text. */
function importsOf(source: string): ImportOf[] {
  const found: ImportOf[] = [];
  for (const match of source.matchAll(IMPORT)) {
    const specifier = match[3] ?? match[4] ?? match[5];
    found.push({ specifier, typeOnly: match[2] !== undefined });
  }
  return found;
}

/**
 * Returns the reason that an import breaks a rule, or `null`. `file` is the path of the importer
 * from `src`, for example `layout/text.ts`.
 */
function ruleOf(file: string, item: ImportOf): string | null {
  const { specifier, typeOnly } = item;
  const layer = file.includes('/') ? file.slice(0, file.indexOf('/')) : '';
  if (specifier.startsWith('node:') || NODE_MODULES.has(specifier.split('/')[0])) {
    return 'a module of Node';
  }
  const relative = specifier.startsWith('.');
  const target = relative ? normalize(layer, specifier) : '';
  if (relative && target.startsWith('..')) {
    return 'a path outside the package';
  }
  const targetLayer = target.includes('/') ? target.slice(0, target.indexOf('/')) : '';
  switch (layer) {
    case 'tree':
      return 'an import of the tree types';
    case 'layout':
      if (relative) {
        return targetLayer === 'layout' || targetLayer === 'tree' ? null : `an import of ${target}`;
      }
      return specifier === 'linebreak' || specifier === 'bidi-js'
        ? null
        : `the module ${specifier}`;
    case 'surface':
      if (relative) {
        if (targetLayer === 'surface' || targetLayer === 'tree') {
          return null;
        }
        return targetLayer === 'layout' && typeOnly ? null : `an import of ${target}`;
      }
      return specifier === 'pdfkit' ||
        specifier.startsWith('pdfkit/standard-fonts/') ||
        specifier === 'fontkit'
        ? null
        : `the module ${specifier}`;
    case 'testing':
      // The entry for the tests of an application: no layer, no render, and no library.
      return relative && (targetLayer === 'testing' || target === 'PDFSmithError')
        ? null
        : `an import of ${specifier}`;
    case 'html':
      // The reader of HTML: the input and its types, and the parser. It does not load the render.
      if (!relative) {
        return specifier === 'parse5' ? null : `the module ${specifier}`;
      }
      if (
        targetLayer === 'html' ||
        target === 'document' ||
        target === 'numbering' ||
        target === 'PDFSmithError'
      ) {
        return null;
      }
      return typeOnly && (target === 'options' || target === 'tree/types')
        ? null
        : `an import of ${target}`;
    default:
      // A module of the entry: each layer but the reader of HTML, and no library.
      if (targetLayer === 'html') {
        return `an import of ${target}`;
      }
      return relative ? null : `the module ${specifier}`;
  }
}

/** The path of a relative import from a folder of `src`, from `src`. */
function normalize(folder: string, specifier: string): string {
  const parts = folder === '' ? [] : [folder];
  for (const part of specifier.split('/')) {
    if (part === '..') {
      if (parts.length === 0) {
        return `../${specifier}`;
      }
      parts.pop();
    } else if (part !== '.') {
      parts.push(part);
    }
  }
  return parts.join('/');
}

describe('the rules of the import graph', () => {
  it('finds each kind of import', () => {
    expect(
      importsOf(
        "import a from 'a';\nimport type { B } from \"b\";\nexport { c } from './c';\nimport 'd';\nconst e = await import('e');\nrequire('f');",
      ),
    ).toEqual([
      { specifier: 'a', typeOnly: false },
      { specifier: 'b', typeOnly: true },
      { specifier: './c', typeOnly: false },
      { specifier: 'd', typeOnly: false },
      { specifier: 'e', typeOnly: false },
      { specifier: 'f', typeOnly: false },
    ]);
  });

  it('fails for each import that the layers forbid', () => {
    const plain = (specifier: string) => ({ specifier, typeOnly: false });
    expect(ruleOf('tree/types.ts', { specifier: './other', typeOnly: true })).not.toBe(null);
    expect(ruleOf('layout/text.ts', plain('pdfkit'))).not.toBe(null);
    expect(ruleOf('layout/text.ts', plain('fontkit'))).not.toBe(null);
    expect(ruleOf('layout/text.ts', plain('../surface/surface'))).not.toBe(null);
    expect(ruleOf('layout/text.ts', plain('../render'))).not.toBe(null);
    expect(ruleOf('surface/surface.ts', plain('../layout/layout'))).not.toBe(null);
    expect(ruleOf('surface/surface.ts', plain('linebreak'))).not.toBe(null);
    expect(ruleOf('surface/surface.ts', plain('../../../other/src/index'))).not.toBe(null);
    expect(ruleOf('render.ts', plain('pdfkit'))).not.toBe(null);
    expect(ruleOf('render.ts', { specifier: 'fontkit', typeOnly: true })).not.toBe(null);
    expect(ruleOf('surface/surface.ts', plain('node:fs'))).not.toBe(null);
    expect(ruleOf('layout/text.ts', plain('stream'))).not.toBe(null);
    expect(ruleOf('render.ts', plain('zlib'))).not.toBe(null);
    expect(ruleOf('testing/readPDF.ts', plain('../render'))).not.toBe(null);
    expect(ruleOf('testing/readPDF.ts', plain('pdfkit'))).not.toBe(null);
    expect(ruleOf('html/readHTML.ts', plain('../render'))).not.toBe(null);
    expect(ruleOf('html/readHTML.ts', plain('../options'))).not.toBe(null);
    expect(ruleOf('html/readHTML.ts', plain('../surface/surface'))).not.toBe(null);
    expect(ruleOf('html/readHTML.ts', plain('pdfkit'))).not.toBe(null);
    expect(ruleOf('render.ts', plain('./html/readHTML'))).not.toBe(null);
    expect(ruleOf('document.ts', plain('parse5'))).not.toBe(null);
  });

  it('accepts each import that the layers allow', () => {
    const plain = (specifier: string) => ({ specifier, typeOnly: false });
    expect(ruleOf('layout/text.ts', plain('linebreak'))).toBe(null);
    expect(ruleOf('layout/text.ts', { specifier: '../tree/types', typeOnly: true })).toBe(null);
    expect(ruleOf('surface/surface.ts', { specifier: '../layout/types', typeOnly: true })).toBe(
      null,
    );
    expect(ruleOf('surface/surface.ts', plain('pdfkit/standard-fonts/Courier'))).toBe(null);
    expect(ruleOf('render.ts', plain('./layout/layout'))).toBe(null);
    expect(ruleOf('testing/index.ts', plain('./readPDF'))).toBe(null);
    expect(ruleOf('html/readHTML.ts', plain('parse5'))).toBe(null);
    expect(ruleOf('html/readHTML.ts', plain('../document'))).toBe(null);
    expect(ruleOf('html/readHTML.ts', plain('./css'))).toBe(null);
    expect(ruleOf('html/readHTML.ts', { specifier: '../options', typeOnly: true })).toBe(null);
  });
});

describe.runIf(isNodeProject)('the import graph of the package', () => {
  it('has no import that the rules of the layers forbid', async () => {
    const { fs, path, url } = await nodeModules();
    const src = path.dirname(url.fileURLToPath(new URL(import.meta.url)));
    const files = fs
      .readdirSync(src, { recursive: true })
      .map((file) => file.split('\\').join('/'))
      .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file));
    expect(files.length).toBeGreaterThan(10);
    const broken: string[] = [];
    for (const file of files) {
      for (const item of importsOf(fs.readFileSync(path.resolve(src, file), 'utf8'))) {
        // A declaration file declares the types of a module: its imports are of that module.
        if (file.endsWith('.d.ts')) {
          continue;
        }
        const reason = ruleOf(file, item);
        if (reason !== null) {
          broken.push(`${file}: ${item.specifier} (${reason})`);
        }
      }
    }
    expect(broken).toEqual([]);
    // Each layer has its files.
    for (const layer of ['tree/', 'layout/', 'surface/', 'testing/']) {
      expect(files.some((file) => file.startsWith(layer))).toBe(true);
    }
  });
});
