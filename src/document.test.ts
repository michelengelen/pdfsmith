/**
 * The document of a render: the defaults of the input, a full tree that stays as it is, the
 * error of each wrong value with its path, and random inputs.
 */
import { describe, expect, it } from 'vitest';
import { BLOCK, PLAIN, heading, paragraph, run } from '../test/fixedMeasurer';
import { CODE_BOX, QUOTE_BOX, TABLE_STYLE } from '../test/styles';
import { PDFSmithError } from './PDFSmithError';
import { countTableColumns, readDocument } from './document';
import { checkRenderInput } from './options';
import type { PDFRenderInput } from './options';
import { renderPDFBytes } from './render';
import { flattenElements, makePNG, pageText, readPDF } from './testing/index';
import type { PDFBlock, PDFList, PDFNote, PDFParagraph } from './tree/types';

function read(blocks: unknown, more: { notes?: unknown; images?: string[]; style?: unknown } = {}) {
  return readDocument({
    direction: 'ltr',
    blocks,
    notes: more.notes,
    images: more.images ?? [],
    style: more.style,
  });
}

/** The first block of an input. */
function first(block: unknown, more?: Parameters<typeof read>[1]): PDFBlock {
  return read([block], more).blocks[0];
}

const TEXT = {
  size: 11,
  lineHeight: 1.4,
  spaceBefore: 0,
  spaceAfter: 8,
  keepWithNext: false,
  align: 'left',
  indent: 0,
  direction: 'ltr',
};

describe('the defaults', () => {
  it('reads a text as a paragraph', () => {
    expect(first('Text')).toEqual({
      kind: 'paragraph',
      style: TEXT,
      anchors: [],
      lang: null,
      content: [{ kind: 'text', text: 'Text', style: PLAIN }],
    });
    expect(first({ kind: 'paragraph', content: 'Text' })).toEqual(first('Text'));
  });

  it('reads the look of a run from the run and from its style', () => {
    const block = first({
      kind: 'paragraph',
      content: [
        'a',
        { text: 'b', bold: true, color: '#abc' },
        { text: 'c', style: { italic: true }, size: 9 },
      ],
    });
    expect(block).toMatchObject({
      content: [
        { text: 'a', style: PLAIN },
        { text: 'b', style: { ...PLAIN, bold: true, color: '#AABBCC' } },
        { text: 'c', style: { ...PLAIN, italic: true, size: 9 } },
      ],
    });
  });

  it('gives a heading the size and the space of its level', () => {
    expect(first({ kind: 'heading', content: 'Title' })).toMatchObject({
      level: 1,
      style: { size: 24, spaceBefore: 18, spaceAfter: 8, keepWithNext: true, lineHeight: 1.2 },
      content: [{ text: 'Title', style: { bold: true } }],
    });
    expect(first({ kind: 'heading', level: 3, content: 'Title' })).toMatchObject({
      style: { size: 15, spaceBefore: 12, spaceAfter: 6 },
    });
  });

  it('gives each block the look of the text of the document', () => {
    const style = { size: 22, lineHeight: 1.2, align: 'justify', spaceAfter: 4 };
    expect(first('Text', { style })).toMatchObject({ style: { ...TEXT, ...style } });
    expect(first({ kind: 'heading', level: 2, content: 'T' }, { style })).toMatchObject({
      style: { size: 36, spaceBefore: 28, spaceAfter: 12, align: 'justify' },
    });
    expect(first({ kind: 'paragraph', content: 'T', style: { size: 8 } }, { style })).toMatchObject(
      { style: { size: 8, lineHeight: 1.2, align: 'justify' } },
    );
  });

  it('reads `start` and `end` with the direction of the block', () => {
    const block = (style: object) => first({ kind: 'paragraph', content: 'T', style });
    expect(block({ align: 'end' })).toMatchObject({ style: { align: 'right' } });
    expect(block({ direction: 'rtl' })).toMatchObject({ style: { align: 'right' } });
    expect(block({ direction: 'rtl', align: 'end' })).toMatchObject({ style: { align: 'left' } });
    expect(block({ direction: 'rtl', align: 'start' })).toMatchObject({
      style: { align: 'right' },
    });
  });

  it('makes the items and the markers of a list', () => {
    const list = first({
      kind: 'list',
      listKind: 'ordered',
      start: 3,
      items: ['One', ['Two', 'More'], { blocks: ['Three'], marker: { kind: 'text', text: 'c)' } }],
    });
    expect(list).toMatchObject({
      numbering: 'Decimal',
      style: { spaceAfter: 8 },
      items: [
        { kind: 'listItem', marker: { kind: 'text', text: '3.' } },
        { marker: { text: '4.' }, blocks: [{ kind: 'paragraph' }, { kind: 'paragraph' }] },
        { marker: { text: 'c)' } },
      ],
    });
    expect(first({ kind: 'list', items: ['a'] })).toMatchObject({
      listKind: 'bullet',
      numbering: 'Disc',
      items: [{ marker: { kind: 'disc' }, blocks: [{ style: { spaceAfter: 3 } }] }],
    });
    expect(
      first({ kind: 'list', listKind: 'task', items: [{ blocks: ['a'], checked: true }, 'b'] }),
    ).toMatchObject({
      numbering: 'None',
      items: [
        { marker: { kind: 'box', checked: true, alt: 'Done' } },
        { marker: { kind: 'box', checked: false, alt: 'Not done' } },
      ],
    });
  });

  it('makes the markers of the numbering of a list', () => {
    const items = ['a', 'b', { blocks: ['c'], marker: { kind: 'text', text: '*' } }];
    const markers = (numbering: string, listKind = 'ordered', start = 1) =>
      (first({ kind: 'list', listKind, numbering, start, items }) as PDFList).items.map(
        (item) => item.marker,
      );
    expect(markers('LowerAlpha', 'ordered', 26)).toEqual([
      { kind: 'text', text: 'z.' },
      { kind: 'text', text: 'aa.' },
      { kind: 'text', text: '*' },
    ]);
    expect(markers('UpperRoman', 'ordered', 3)).toEqual([
      { kind: 'text', text: 'III.' },
      { kind: 'text', text: 'IV.' },
      { kind: 'text', text: '*' },
    ]);
    expect(markers('LowerRoman', 'ordered', 0)[0]).toEqual({ kind: 'text', text: '0.' });
    expect(markers('UpperAlpha')[1]).toEqual({ kind: 'text', text: 'B.' });
    expect(markers('Square', 'bullet')[0]).toEqual({ kind: 'square' });
    expect(markers('Circle', 'bullet')[0]).toEqual({ kind: 'circle' });
    expect(markers('None', 'bullet')[0]).toEqual({ kind: 'text', text: '' });
    expect(markers('Decimal', 'bullet', 9)[0]).toEqual({ kind: 'text', text: '9.' });
    expect(markers('UpperRoman', 'task')[0]).toEqual({
      kind: 'box',
      checked: false,
      alt: 'Not done',
    });
  });

  it('gives a note reference the label of its note, as superscript text', () => {
    const result = read(
      [
        {
          kind: 'paragraph',
          content: [
            'A',
            { kind: 'noteRef', note: 0 },
            { kind: 'noteRef', note: 1 },
            { kind: 'noteRef', note: 1, label: 'x', style: { verticalAlign: 'baseline' } },
          ],
        },
      ],
      { notes: [{ label: '*', blocks: ['One'] }, { blocks: ['Two'] }] },
    );
    expect(result.notes.map((note) => note.label)).toEqual(['*', '2']);
    expect((result.blocks[0] as PDFParagraph).content.slice(1)).toMatchObject([
      { label: '*', title: 'Footnote *', style: { verticalAlign: 'superscript' } },
      { label: '2', title: 'Footnote 2', style: { verticalAlign: 'superscript' } },
      { label: 'x', title: 'Footnote x', style: { verticalAlign: 'baseline' } },
    ]);
  });

  it('checks the number of the widths of the columns', () => {
    const rows = [
      ['a', { content: 'b', colSpan: 2 }],
      ['c', { content: 'd', rowSpan: 2 }, 'e'],
      ['f', 'g'],
    ];
    expect(first({ kind: 'table', rows, columnWidths: [10, null, 30] })).toMatchObject({
      columnWidths: [10, null, 30],
    });
    expect(() => first({ kind: 'table', rows, columnWidths: [10, 20] })).toThrow(
      '`blocks[0].columnWidths` of the input has 2 widths, and the table has 3 columns',
    );
    expect(() => first({ kind: 'table', rows: [['a']], columnWidths: [10, 20] })).toThrow(
      expect.objectContaining({ code: 'invalid-input' }),
    );
    expect(countTableColumns(rows)).toBe(3);
    expect(countTableColumns([{ cells: ['a', 'b'] }, ['c']])).toBe(2);
    expect(countTableColumns([[{ content: 'a', colSpan: 5000 }]])).toBe(1000);
    expect(countTableColumns([])).toBe(0);
  });

  it('makes the cells of a table, with header cells in the header rows', () => {
    const table = first({
      kind: 'table',
      headerRows: 1,
      caption: 'Numbers',
      rows: [
        ['Name', { content: 'Value', colSpan: 2 }],
        ['a', { blocks: ['b', 'c'], background: '#eee' }, { content: 'd', header: true }],
      ],
    });
    expect(table).toMatchObject({
      columnWidths: null,
      layout: false,
      direction: 'ltr',
      caption: { kind: 'caption', style: { size: 10 }, content: [{ text: 'Numbers' }] },
      rows: [
        {
          cells: [
            { header: true, colSpan: 1, blocks: [{ content: [{ style: { bold: true } }] }] },
            { header: true, colSpan: 2, rowSpan: 1, verticalAlign: 'top' },
          ],
        },
        {
          cells: [
            { header: false, blocks: [{ style: { spaceAfter: 0 }, content: [{ style: PLAIN }] }] },
            { background: '#EEEEEE', blocks: [{ kind: 'paragraph' }, { kind: 'paragraph' }] },
            { header: true, blocks: [{ content: [{ style: { bold: true } }] }] },
          ],
        },
      ],
    });
  });

  it('gives the text of a cell the alignment of the cell', () => {
    const table = first({
      kind: 'table',
      rows: [
        [
          { content: '12', align: 'end' },
          { blocks: ['a', 'b'], align: 'center' },
        ],
      ],
    });
    expect(table).toMatchObject({
      rows: [
        {
          cells: [
            { blocks: [{ style: { align: 'right' } }] },
            { blocks: [{ style: { align: 'center' } }, { style: { align: 'center' } }] },
          ],
        },
      ],
    });
    expect(() => first({ kind: 'table', rows: [[{ content: '', align: 'top' }]] })).toThrow(
      '`blocks[0].rows[0][0].align` of the input is "top"',
    );
  });

  it('adds the address of an image block to the addresses, one time', () => {
    const document = read(
      [
        { kind: 'image', src: 'b.png', alt: 'B', width: '50%' },
        { kind: 'image', src: 'a.png', width: 120 },
        { kind: 'image', src: 'b.png' },
        { kind: 'image', image: 0, width: { value: 30, unit: 'pt' } },
      ],
      { images: ['a.png'] },
    );
    expect(document.images).toEqual(['a.png', 'b.png']);
    expect(document.blocks).toMatchObject([
      { image: 1, alt: 'B', align: 'left', height: null, width: { value: 50, unit: '%' } },
      { image: 0, alt: null, width: { value: 120, unit: 'pt' } },
      { image: 1, width: null },
      { image: 0, width: { value: 30, unit: 'pt' } },
    ]);
  });

  it('gives a link its color and a line, and a note its number', () => {
    const document = read(
      [
        {
          kind: 'paragraph',
          content: [
            { kind: 'link', url: 'https://example.com/a', content: 'A link' },
            { kind: 'link', anchor: 'top', content: [{ text: 'Up', color: '#000' }] },
            { kind: 'noteRef', note: 0 },
            { kind: 'anchor', name: 'top' },
            { kind: 'break' },
          ],
        },
      ],
      { notes: [{ blocks: ['The note.'] }] },
    );
    expect(document.blocks[0]).toMatchObject({
      content: [
        {
          url: 'https://example.com/a',
          anchor: null,
          title: null,
          content: [{ text: 'A link', style: { color: '#1155CC', underline: true } }],
        },
        { url: null, anchor: 'top', content: [{ style: { color: '#000000', underline: true } }] },
        {
          kind: 'noteRef',
          note: 0,
          label: '1',
          title: 'Footnote 1',
          style: { ...PLAIN, verticalAlign: 'superscript' },
        },
        { kind: 'anchor', name: 'top' },
        { kind: 'break', style: PLAIN },
      ],
    });
    expect(document.notes).toMatchObject([
      { label: '1', size: 8.8, blocks: [{ kind: 'paragraph', style: { size: 8.8 } }] },
    ]);
  });

  it('gives a container and a code block the box of its kind', () => {
    expect(first({ kind: 'quote', blocks: ['Text'] })).toMatchObject({
      name: null,
      direction: 'ltr',
      style: { inset: 15, bar: '#C8C8C8', barWidth: 3 },
      blocks: [{ kind: 'paragraph' }],
    });
    expect(
      first({ kind: 'box', name: 'warning', style: { fill: null }, blocks: [] }),
    ).toMatchObject({ name: 'warning', style: { padding: 8, fill: null, border: '#DDDDDD' } });
    expect(first({ kind: 'group', blocks: [] })).toMatchObject({ style: { padding: 0 } });
    expect(first({ kind: 'code', content: 'let a;' })).toMatchObject({
      content: [{ text: 'let a;', style: { ...PLAIN, family: 'Courier' } }],
      style: { size: 10, align: 'left', direction: 'ltr' },
      box: { padding: 8, fill: '#F4F4F4' },
    });
    expect(first({ kind: 'rule' })).toEqual({
      kind: 'rule',
      color: '#C8C8C8',
      style: { ...TEXT, spaceBefore: 8, spaceAfter: 8 },
    });
    expect(first({ kind: 'pageBreak' })).toEqual({ kind: 'pageBreak' });
    expect(first({ kind: 'figure', blocks: [{ kind: 'caption', content: 'C' }] })).toMatchObject({
      blocks: [{ kind: 'caption', style: { size: 10, spaceBefore: 4 } }],
    });
  });

  it('gives the blocks of a container from right to left the direction and the start side', () => {
    expect(first({ kind: 'group', direction: 'rtl', blocks: ['Text'] })).toMatchObject({
      blocks: [{ style: { direction: 'rtl', align: 'right' } }],
    });
  });
});

/** A full tree with each kind of block and of inline content. */
function fullTree(): { blocks: PDFBlock[]; notes: PDFNote[] } {
  const cell = (text: string, header: boolean) => ({
    colSpan: 1,
    rowSpan: 1,
    header,
    background: header ? '#EEEEEE' : null,
    verticalAlign: 'middle' as const,
    blocks: [paragraph(text)],
  });
  return {
    blocks: [
      heading(2, 'Title'),
      {
        kind: 'paragraph',
        style: { ...BLOCK, align: 'justify', indent: 12 },
        anchors: ['start'],
        lang: 'de',
        content: [
          run('Text ', { bold: true, size: 9, family: 'Mono', lang: 'fr' }),
          { kind: 'break', style: PLAIN },
          { kind: 'anchor', name: 'here' },
          {
            kind: 'link',
            url: 'https://example.com/',
            anchor: null,
            title: 'Example',
            content: [run('link', { color: '#112233' })],
          },
          { kind: 'link', url: null, anchor: 'here', title: null, content: [run('up')] },
          { kind: 'noteRef', note: 0, label: 'a', title: 'Note a', style: PLAIN },
        ],
      },
      { kind: 'unmapped', nodeType: 'widget', style: BLOCK, anchors: [], lang: null, content: [] },
      { kind: 'code', style: BLOCK, anchors: [], lang: null, content: [run('x')], box: CODE_BOX },
      {
        kind: 'list',
        listKind: 'ordered',
        numbering: 'UpperRoman',
        style: BLOCK,
        items: [
          { kind: 'listItem', marker: { kind: 'text', text: 'I.' }, blocks: [paragraph('One')] },
          {
            kind: 'listItem',
            marker: { kind: 'box', checked: true, alt: 'Done' },
            blocks: [paragraph('Two')],
          },
          { kind: 'listItem', marker: { kind: 'square' }, blocks: [] },
        ],
      },
      { kind: 'quote', name: null, style: QUOTE_BOX, direction: 'rtl', blocks: [paragraph('Q')] },
      {
        kind: 'figure',
        blocks: [
          {
            kind: 'image',
            image: 0,
            width: { value: 50, unit: '%' },
            height: 40,
            align: 'center',
            alt: 'A chart',
            style: BLOCK,
          },
          { kind: 'caption', style: BLOCK, anchors: [], lang: null, content: [run('Caption')] },
        ],
      },
      { kind: 'rule', style: BLOCK, color: '#C8C8C8' },
      { kind: 'pageBreak' },
      {
        kind: 'table',
        columnWidths: [100, null],
        rows: [{ cells: [cell('A', true), cell('B', true)] }, { cells: [cell('1', false)] }],
        caption: { kind: 'caption', style: BLOCK, anchors: [], lang: null, content: [run('T')] },
        style: TABLE_STYLE,
        direction: 'ltr',
        layout: false,
      },
    ],
    notes: [{ label: 'a', size: 8, blocks: [paragraph('The note.')] }],
  };
}

describe('a full tree', () => {
  it('comes back with the same values', () => {
    const tree = fullTree();
    const document = read(tree.blocks, { notes: tree.notes, images: ['a.png'] });
    expect(document.blocks).toEqual(tree.blocks);
    expect(document.notes).toEqual(tree.notes);
    expect(document.images).toEqual(['a.png']);
  });

  it('comes back with the same values after JSON', () => {
    const tree = fullTree();
    const copy = JSON.parse(JSON.stringify(tree));
    const document = read(copy.blocks, { notes: copy.notes, images: ['a.png'] });
    expect(document.blocks).toEqual(tree.blocks);
    expect(document.notes).toEqual(tree.notes);
  });
});

describe('a wrong value', () => {
  const noteRef = { kind: 'paragraph', content: [{ kind: 'noteRef', note: 1 }] };
  it.each<[string, unknown, string]>([
    ['a number as a block', [7], '`blocks[0]` of the input is 7, not a block'],
    ['a block without a kind', [{}], '`blocks[0].kind` of the input is missing'],
    ['an unknown kind', [{ kind: 'para' }], '`blocks[0].kind` of the input is "para"'],
    [
      'an unknown field',
      [{ kind: 'paragraph', content: '', colour: 1 }],
      '`blocks[0].colour` of the input has a name that the render does not know',
    ],
    [
      'an unknown field of a style',
      [{ kind: 'paragraph', content: '', style: { bold: true } }],
      '`blocks[0].style.bold` of the input has a name',
    ],
    [
      'a missing content',
      [{ kind: 'paragraph' }],
      '`blocks[0].content` of the input is undefined, not a list',
    ],
    [
      'a wrong run',
      [{ kind: 'paragraph', content: [{ text: 5 }] }],
      '`blocks[0].content[0].text` of the input is 5, not a text',
    ],
    [
      'a wrong size',
      [{ kind: 'paragraph', content: [{ text: 'a', size: -1 }] }],
      '`blocks[0].content[0].size` of the input is -1, not a number from 0.5 to 2000',
    ],
    [
      'a size that is no number',
      [{ kind: 'paragraph', content: '', style: { size: Number.NaN } }],
      '`blocks[0].style.size` of the input is NaN',
    ],
    [
      'a wrong color',
      [{ kind: 'paragraph', content: [{ text: 'a', color: 'red' }] }],
      '`blocks[0].content[0].color` of the input is "red", not a color',
    ],
    [
      'a wrong language',
      [{ kind: 'paragraph', content: '', lang: 'en_US' }],
      '`blocks[0].lang` of the input is "en_US", not a language tag',
    ],
    [
      'a wrong level',
      [{ kind: 'heading', level: 7, content: '' }],
      '`blocks[0].level` of the input is 7',
    ],
    [
      'a level that is no whole number',
      [{ kind: 'heading', level: 1.5, content: '' }],
      '`blocks[0].level` of the input is 1.5, not a whole number',
    ],
    [
      'a link with a script',

      [
        {
          kind: 'paragraph',
          content: [{ kind: 'link', url: 'javascript:alert(1)', content: 'a' }],
        },
      ],
      '`blocks[0].content[0].url` of the input is "javascript:alert(1)", not an absolute URL',
    ],
    [
      'a link in a link',
      [
        {
          kind: 'paragraph',
          content: [{ kind: 'link', url: 'https://a.example', content: [{ kind: 'link' }] }],
        },
      ],
      '`blocks[0].content[0].content[0].kind` of the input is "link"',
    ],
    ['a note that the input does not have', [noteRef], '`blocks[0].content[0].note` of the input'],
    ['an image without an address', [{ kind: 'image' }], '`blocks[0]` of the input names no image'],
    [
      'an image index outside the list',
      [{ kind: 'image', image: 0 }],
      '`blocks[0]` of the input names no image',
    ],
    [
      'a wrong width',
      [{ kind: 'image', src: 'a.png', width: '50px' }],
      '`blocks[0].width` of the input is "50px"',
    ],
    [
      'a wrong item of a list',
      [{ kind: 'list', items: [{ blocks: 'a' }] }],
      '`blocks[0].items[0].blocks` of the input is "a", not a list',
    ],
    [
      'a wrong cell',
      [{ kind: 'table', rows: [['a', { content: 'b', colSpan: 0 }]] }],
      '`blocks[0].rows[0][1].colSpan` of the input is 0',
    ],
    [
      'a cell with a text and blocks',
      [{ kind: 'table', rows: [{ cells: [{ content: 'b', blocks: [] }] }] }],
      '`blocks[0].rows[0].cells[0]` of the input has `content` and `blocks`',
    ],
    [
      'a wrong block in a container',
      [{ kind: 'quote', blocks: [{ kind: 'box', blocks: [null] }] }],
      '`blocks[0].blocks[0].blocks[0]` of the input is null, not a block',
    ],
    ['blocks that are no list', { kind: 'paragraph' }, '`blocks` of the input is an object'],
  ])('throws for %s', (_name, blocks, message) => {
    expect(() => read(blocks)).toThrow(PDFSmithError);
    expect(() => read(blocks)).toThrow(message);
  });

  it('throws for a wrong note and a wrong look of the text', () => {
    expect(() => read([], { notes: [{ blocks: [], size: 0 }] })).toThrow(
      '`notes[0].size` of the input is 0',
    );
    expect(() => read([], { notes: ['a'] })).toThrow('`notes[0]` of the input is "a"');
    expect(() => read([], { style: { lineHeight: 99 } })).toThrow('`style.lineHeight`');
  });

  it('throws for a tree that is too deep, without a stack overflow', () => {
    let block: unknown = 'Text';
    for (let depth = 0; depth < 5000; depth += 1) {
      block = { kind: 'group', blocks: [block] };
    }
    expect(() => read([block])).toThrow('is more than 200 levels deep');
    // A long path loses its middle.
    expect(() => read([block])).toThrow(
      /`blocks\[0\]\.blocks\[0\][^`]{40,60}\.\.\.[^`]{150,170}` of the input/,
    );
  });

  it('gives the code "invalid-input"', () => {
    expect(() => read([{ kind: 'para' }])).toThrow(
      expect.objectContaining({ code: 'invalid-input' }),
    );
  });

  it('says what happened, why, and what to do', () => {
    expect(() => read([{ kind: 'heading', level: 9, content: '' }])).toThrow(
      'pdfsmith: The value at `blocks[0].level` of the input is 9, not a number from 1 to 6. ' +
        'The render makes the file from the input, so it cannot use this value. ' +
        'Pass a number from 1 to 6, or remove the field.',
    );
  });
});

describe('a render of the input', () => {
  it('makes a tagged file from plain JSON', async () => {
    const input: PDFRenderInput = JSON.parse(
      JSON.stringify({
        title: 'Report',
        blocks: [
          { kind: 'heading', content: 'Report' },
          'A paragraph of text.',
          { kind: 'list', items: ['One', 'Two'] },
          {
            kind: 'table',
            headerRows: 1,
            rows: [
              ['Name', 'Value'],
              ['a', '1'],
            ],
          },
          { kind: 'quote', blocks: ['A quote.'] },
          { kind: 'code', content: 'let a = 1;' },
        ],
      }),
    );
    const file = await readPDF(await renderPDFBytes(input));
    expect(file.title).toBe('Report');
    expect(pageText(file.pages[0])).toContain('A paragraph of text.');
    const types = flattenElements(file.structure!).map(({ element }) => element.type);
    expect(types).toEqual(expect.arrayContaining(['H1', 'P', 'L', 'LI', 'Table', 'TH', 'TD']));
    expect(types).toEqual(expect.arrayContaining(['BlockQuote', 'Code']));
  });

  it('reports each image without an alternative text, one time for each address', async () => {
    const entries: unknown[] = [];
    await renderPDFBytes(
      {
        blocks: [
          { kind: 'image', src: 'a.png' },
          { kind: 'image', src: 'a.png' },
          { kind: 'image', src: 'b.png', alt: 'A chart' },
          { kind: 'image', src: 'c.png', alt: '' },
          { kind: 'figure', blocks: [{ kind: 'image', src: 'd.png' }] },
        ],
      },
      { resolveImage: () => makePNG(2, 2), onReport: (entry) => entries.push(entry) },
    );
    expect(entries).toEqual([
      { reason: 'alt', src: 'a.png' },
      { reason: 'alt', src: 'd.png' },
    ]);
  });

  it('writes the author, the subject, and the keywords of the document', async () => {
    const file = await readPDF(
      await renderPDFBytes({
        title: 'Report',
        author: ' Ada\u0000 Lovelace ',
        subject: 'The numbers of the year',
        keywords: ['numbers', 'year'],
        blocks: [],
      }),
    );
    expect(file).toMatchObject({
      title: 'Report',
      author: 'Ada Lovelace',
      subject: 'The numbers of the year',
      keywords: 'numbers, year',
    });
    const plain = await readPDF(await renderPDFBytes({ blocks: [], keywords: 'one, two' }));
    expect(plain).toMatchObject({ author: null, subject: null, keywords: 'one, two' });
  });

  it('checks an input without a render', () => {
    expect(() => checkRenderInput({ blocks: ['Text', { kind: 'rule' }] })).not.toThrow();
    expect(() => checkRenderInput({ blocks: [{ kind: 'rule', color: 'red' }] })).toThrow(
      '`blocks[0].color` of the input is "red", not a color',
    );
    expect(() => checkRenderInput({ blocks: [], style: { size: 0 } })).toThrow('`style.size`');
  });

  it('rejects for a wrong block', async () => {
    await expect(
      renderPDFBytes({ blocks: [{ kind: 'heading', level: 0 } as never] }),
    ).rejects.toThrow('`blocks[0].level`');
  });
});

// A random number generator with a seed (mulberry32), so a failure can run again.
function random(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0; // eslint-disable-line no-bitwise -- The generator works on 32 bits.
    let value = Math.imul(state ^ (state >>> 15), 1 | state); // eslint-disable-line no-bitwise -- See above.
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value; // eslint-disable-line no-bitwise -- See above.
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296; // eslint-disable-line no-bitwise -- See above.
  };
}

const JUNK: readonly unknown[] = [
  null,
  true,
  false,
  0,
  -1,
  1,
  2,
  7,
  0.5,
  1e9,
  1e308,
  Number.NaN,
  Number.POSITIVE_INFINITY,
  '',
  'a',
  'rtl',
  'paragraph',
  'table',
  'link',
  '#fff',
  '100%',
  '\u0000‮\uD800',
  'x'.repeat(300),
  [],
  {},
  [[]],
  [null],
  { kind: 'paragraph' },
  { kind: 'table', rows: [[{ colSpan: 1000, rowSpan: 1000 }]] },
  { blocks: [] },
  { __proto__: null },
  { toString: 1, constructor: 2, hasOwnProperty: 3 },
];

/** A valid input with each kind of block. */
function validInput(): { [key: string]: unknown } {
  return {
    title: 'A document',
    lang: 'en',
    images: ['a.png'],
    style: { size: 10, lineHeight: 1.3 },
    notes: [{ blocks: ['A note.'] }],
    blocks: [
      { kind: 'heading', level: 2, content: 'A title' },
      'Text.',
      {
        kind: 'paragraph',
        style: { align: 'justify', indent: 4 },
        anchors: ['a'],
        content: [
          'Some ',
          { text: 'bold', bold: true, size: 12, color: '#123' },
          { kind: 'break' },
          { kind: 'link', url: 'https://example.com', content: ['a ', { text: 'link' }] },
          { kind: 'noteRef', note: 0 },
          { kind: 'anchor', name: 'b' },
        ],
      },
      {
        kind: 'list',
        listKind: 'ordered',
        start: 2,
        items: ['One', ['Two'], { blocks: ['Three', { kind: 'list', items: ['In'] }] }],
      },
      {
        kind: 'quote',
        direction: 'rtl',
        style: { inset: 10 },
        blocks: ['Quote', { kind: 'rule' }],
      },
      {
        kind: 'box',
        name: 'note',
        blocks: [{ kind: 'code', content: 'x\ty', box: { padding: 2 } }],
      },
      {
        kind: 'figure',
        blocks: [
          { kind: 'image', src: 'b.png', width: '50%', height: 20 },
          { kind: 'caption', content: 'C' },
        ],
      },
      { kind: 'image', image: 0, width: 30, align: 'center', alt: 'Alt' },
      { kind: 'pageBreak' },
      {
        kind: 'table',
        headerRows: 1,
        columnWidths: [50, null, 80],
        caption: 'Table',
        style: { paddingX: 2, border: '#000' },
        rows: [
          ['A', { content: 'B', colSpan: 2 }],
          [{ content: 'a', rowSpan: 2, background: '#eee' }, 'b', { blocks: ['c', 'd'] }],
          { cells: ['e', { content: 'f', verticalAlign: 'bottom', header: true }] },
        ],
      },
      { kind: 'unmapped', nodeType: 'x', content: 'Unmapped' },
    ],
  };
}

/** Each place of a value: the object or the list that has it, and its key. */
function places(
  value: unknown,
  into: [object, string | number][] = [],
): [object, string | number][] {
  if (Array.isArray(value)) {
    value.forEach((item, index) => {
      into.push([value, index]);
      places(item, into);
    });
  } else if (typeof value === 'object' && value !== null) {
    for (const key of Object.keys(value)) {
      into.push([value, key]);
      places((value as { [key: string]: unknown })[key], into);
    }
  }
  return into;
}

describe('random inputs', () => {
  it('reads each input, or throws the error of the package', () => {
    const next = random(20261210);
    const pick = <Value>(values: readonly Value[]): Value =>
      values[Math.floor(next() * values.length)];
    let read1 = 0;
    for (let round = 0; round < 4000; round += 1) {
      const input = validInput();
      const changes = 1 + Math.floor(next() * 3);
      for (let change = 0; change < changes; change += 1) {
        const [holder, key] = pick(places(input));
        const junk = structuredClone(pick(JUNK));
        if (next() < 0.15 && !Array.isArray(holder)) {
          (holder as { [key: string]: unknown })[pick(['kind', 'style', 'blocks', 'x'])] = junk;
        } else {
          (holder as { [key: string | number]: unknown })[key] = junk;
        }
      }
      try {
        readDocument({
          direction: 'ltr',
          blocks: input.blocks,
          notes: input.notes,
          images: Array.isArray(input.images)
            ? input.images.filter((src) => typeof src === 'string')
            : [],
          style: input.style,
        });
        read1 += 1;
      } catch (error) {
        if (!(error instanceof PDFSmithError)) {
          throw new Error(`Round ${round}: ${String(error)}\n${JSON.stringify(input)}`, {
            cause: error,
          });
        }
        expect(error.message).toMatch(/^pdfsmith: The value at `[^`]+` of the input /);
      }
    }
    // Some changes keep the input valid: a text in place of a text, a number in its range.
    expect(read1).toBeGreaterThan(100);
    expect(read1).toBeLessThan(3900);
  });

  it('renders each input that the reader accepts', async () => {
    const next = random(1210);
    const pick = <Value>(values: readonly Value[]): Value =>
      values[Math.floor(next() * values.length)];
    let files = 0;
    for (let round = 0; round < 400; round += 1) {
      const input = validInput();
      const [holder, key] = pick(places(input));
      (holder as { [key: string | number]: unknown })[key] = structuredClone(pick(JUNK));
      let bytes: Uint8Array | null = null;
      try {
        // eslint-disable-next-line no-await-in-loop -- One render at a time.
        bytes = await renderPDFBytes(input as never, {
          resolveImage: () => null,
          signal: AbortSignal.timeout(20000),
        });
      } catch (error) {
        if (!(error instanceof PDFSmithError)) {
          throw new Error(`Round ${round}: ${String(error)}\n${JSON.stringify(input)}`, {
            cause: error,
          });
        }
      }
      if (bytes !== null) {
        files += 1;
        // eslint-disable-next-line no-await-in-loop -- One file at a time.
        expect((await readPDF(bytes)).pages.length, `round ${round}`).toBeGreaterThan(0);
      }
    }
    expect(files).toBeGreaterThan(20);
  }, 120000);
});
