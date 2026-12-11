/**
 * The pack of a file: the objects without a stream are in compressed object streams, and the
 * cross-reference table is a compressed stream. The reader of `pdfsmith/testing` reads both forms.
 */
import { describe, expect, it } from 'vitest';
import { heading, paragraph } from '../test/fixedMeasurer';
import { renderPDFBytes } from './index';
import { canPack, packFile } from './pack';
import { flattenElements, pageText, readPDF } from './testing/index';

const decoder = new TextDecoder('latin1');
const encoder = new TextEncoder();

/** A small file in the form of `pdfkit`: a table, a trailer, and five objects. */
function plainFile(): Uint8Array {
  const objects = [
    '<<\n/Type /Catalog\n/Pages 2 0 R\n/Lang (en)\n>>',
    '<<\n/Type /Pages\n/Count 1\n/Kids [3 0 R]\n>>',
    '<<\n/Type /Page\n/Parent 2 0 R\n/MediaBox [0 0 200 200]\n/Contents 4 0 R\n>>',
    '<<\n/Length 11\n>>\nstream\n0 0 10 10 re\nendstream',
    '<<\n/Title (Plain)\n>>',
  ];
  let text = '%PDF-1.7\n';
  const offsets: number[] = [];
  objects.forEach((body, index) => {
    offsets.push(text.length);
    text += `${index + 1} 0 obj\n${body}\nendobj\n`;
  });
  const table = text.length;
  text += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) {
    text += `${String(offset).padStart(10, '0')} 00000 n \n`;
  }
  text += `trailer\n<<\n/Size ${objects.length + 1}\n/Root 1 0 R\n/Info 5 0 R\n>>\nstartxref\n${table}\n%%EOF\n`;
  return encoder.encode(text);
}

describe('the pack', () => {
  it('runs on this platform', () => {
    expect(canPack()).toBe(true);
  });

  it('replaces the table with a stream and keeps the catalog, the information, and each stream', async () => {
    const plain = plainFile();
    const packed = await packFile(plain);
    const text = decoder.decode(packed);
    expect(text.startsWith('%PDF-1.7\n')).toBe(true);
    expect(text).not.toMatch(/\nxref\n/);
    expect(text).not.toContain('trailer');
    expect(text).toContain('/Type /XRef');
    expect(text).toContain('/Type /ObjStm\n/N 2\n');
    // The catalog, the information dictionary, and the content stream are as they were.
    expect(text).toContain('1 0 obj\n<<\n/Type /Catalog\n/Pages 2 0 R\n/Lang (en)\n>>\nendobj\n');
    expect(text).toContain('5 0 obj\n<<\n/Title (Plain)\n>>\nendobj\n');
    expect(text).toContain('stream\n0 0 10 10 re\nendstream');
    // The page tree and the page are in the object stream.
    expect(text).not.toContain('/Type /Pages');
    expect(text).toMatch(/\/Size 8\n\/W \[1 \d 2\]\n\/Root 1 0 R\n\/Info 5 0 R\n/);
    const start = Number(/startxref\n(\d+)\n%%EOF\n$/.exec(text)![1]);
    expect(text.slice(start, start + 8)).toBe('7 0 obj\n');
    const file = await readPDF(packed);
    expect(file.title).toBe('Plain');
    expect(file.lang).toBe('en');
    expect(file.pages).toHaveLength(1);
    expect(file.pages[0].width).toBe(200);
  });

  it('returns a file of another form without a change', async () => {
    const packed = await packFile(plainFile());
    // A packed file has no table.
    expect(await packFile(packed)).toBe(packed);
    const noise = encoder.encode('not a file');
    expect(await packFile(noise)).toBe(noise);
    const text = decoder.decode(plainFile());
    for (const changed of [
      text.replace('00000 n \n', '00001 n \n'),
      text.replace('/Root 1 0 R\n', '/Root 1 0 R\n/Encrypt 9 0 R\n'),
      text.replace('startxref\n', 'startxref\n1'),
      text.replace('2 0 obj', '9 0 obj'),
    ]) {
      const bytes = encoder.encode(changed);
      // eslint-disable-next-line no-await-in-loop -- Each case is one small file.
      expect(await packFile(bytes)).toBe(bytes);
    }
  });

  it('packs the file of a render, and the reader gives the same content', async () => {
    const blocks = [
      heading(1, 'Title'),
      ...Array.from({ length: 80 }, (_, index) => paragraph(`Text ${index}`)),
    ];
    const bytes = await renderPDFBytes({ title: 'Packed', blocks });
    const text = decoder.decode(bytes);
    expect(text).toContain('/Type /XRef');
    expect(text).toContain('/Type /ObjStm');
    expect(text).not.toMatch(/\nxref\n/);
    // The catalog stays outside the object streams: a simple tool finds the mark of the tags.
    expect(text).toContain('/Type /Catalog');
    expect(text).toContain('/StructTreeRoot');
    // The structure elements are in the object streams.
    expect(text).not.toContain('/S /P');
    const file = await readPDF(bytes);
    expect(file.title).toBe('Packed');
    expect(flattenElements(file.structure!).map(({ element }) => element.type)).toEqual([
      'Document',
      'H1',
      ...Array.from({ length: 80 }, () => 'P'),
    ]);
    expect(pageText(file.pages[0])).toContain('Text 0');
    expect(file.pages.length).toBeGreaterThan(1);
    // 82 structure elements as text objects need more than 5,000 bytes, and a table entry each.
    expect(bytes.length).toBeLessThan(9000);
  });
});
