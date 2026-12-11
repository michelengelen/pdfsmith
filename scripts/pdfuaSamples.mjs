// The inputs of the validation of PDF/UA-1: each feature of the package, and the hard cases.
// A sample with `refused` breaks a rule: the render must throw, and its message has this text.
import { readHTML } from '../dist/html.js';

const h = (level, content) => ({ kind: 'heading', level, content });

const basic = [
  h(1, 'Title'),
  {
    kind: 'paragraph',
    content: [
      'Text with ',
      { kind: 'link', url: 'https://example.com', title: 'Example', content: 'a link' },
      ', ',
      { kind: 'link', url: 'https://example.com/no-title', content: 'a link without a title' },
      ', and ',
      { kind: 'link', anchor: 'end', content: 'a link to the end' },
      '. A note',
      { kind: 'noteRef', note: 0 },
      ' and one more',
      { kind: 'noteRef', note: 1 },
      '.',
    ],
  },
  {
    kind: 'paragraph',
    content: [
      { text: 'Bold', bold: true },
      ' ',
      { text: 'italic', italic: true },
      ' ',
      { text: 'underline', underline: true },
      ' ',
      { text: 'strike', strike: true },
      ' ',
      { text: 'code', code: true },
      ' ',
      { text: 'sub', verticalAlign: 'subscript' },
      ' ',
      { text: 'marked', highlight: '#FFFF00', color: '#AA0000' },
      { kind: 'break' },
      'A second line.',
    ],
  },
  h(2, 'Lists'),
  {
    kind: 'list',
    items: ['One', { blocks: ['Two', { kind: 'list', listKind: 'ordered', items: ['a', 'b'] }] }],
  },
  {
    kind: 'list',
    listKind: 'task',
    items: [
      { checked: true, blocks: ['Done'] },
      { checked: false, blocks: ['Open'] },
    ],
  },
  { kind: 'list', listKind: 'ordered', start: 4, items: ['Four', 'Five'] },
  h(2, 'Tables'),
  {
    kind: 'table',
    headerRows: 1,
    caption: 'A table with spans',
    rows: [
      ['Name', 'Value', 'Unit'],
      [{ content: 'Wide', colSpan: 2 }, 'x'],
      [{ content: 'Tall', rowSpan: 2 }, '1', 'm'],
      ['2', { content: 'kg', background: '#EEEEEE', align: 'end' }],
      [{ header: true, content: 'Row header' }, '3', 's'],
    ],
  },
  {
    kind: 'table',
    rows: [
      ['Only', 'data'],
      ['cells', 'here'],
    ],
  },
  h(2, 'Figures'),
  {
    kind: 'figure',
    blocks: [
      { kind: 'image', src: 'a.png', alt: 'A chart' },
      { kind: 'caption', content: 'The caption of the chart' },
    ],
  },
  { kind: 'image', src: 'b.png', alt: 'A second chart', width: 80 },
  { kind: 'image', src: 'c.png', alt: '' },
  h(2, 'Other blocks'),
  { kind: 'quote', blocks: ['A quote.', { kind: 'paragraph', content: 'Its second paragraph.' }] },
  { kind: 'box', name: 'warning', blocks: ['A box.'] },
  { kind: 'rule' },
  { kind: 'code', content: 'let a = 1;\nlet b = 2;' },
  { kind: 'unmapped', nodeType: 'custom', content: 'An unmapped block.' },
  { kind: 'pageBreak' },
  { kind: 'heading', level: 3, content: 'End', anchors: ['end'] },
  'The last paragraph.',
];

const html = `<!doctype html><html lang="en"><head><title>From HTML</title>
<meta name="author" content="A writer"></head><body>
<h1 id="top">From HTML</h1>
<p>A <strong>bold</strong> <em>word</em>, <a href="https://example.com/">a link</a>,
<a href="#notes">a link to the notes</a>, <code>code</code>, <sub>sub</sub>, <mark>mark</mark>,
and <q>a quote</q>.</p>
<h2>Lists</h2>
<ul><li>One<ul><li>Deep</li></ul></li><li><input type="checkbox" checked> Done</li></ul>
<ol start="3" reversed><li>Three</li><li>Two</li></ol>
<dl><dt>Term</dt><dd>Its description</dd></dl>
<h2>Table</h2>
<table><caption>The numbers</caption>
<thead><tr><th>Name</th><th colspan="2">Values</th></tr></thead>
<tbody><tr><th scope="row">A</th><td>1</td><td rowspan="2">2</td></tr>
<tr><td>B</td><td>3</td></tr></tbody></table>
<h2 id="notes">Notes</h2>
<blockquote><p>A quote block.</p></blockquote>
<figure><img src="a.png" alt="A picture" width="120"><figcaption>The picture</figcaption></figure>
<p><img src="b.png" alt=""></p>
<details><summary>More</summary><p>Hidden text.</p></details>
<pre><code>const a = 1;\nconst b = 2;</code></pre>
<hr>
<p style="text-align:center;color:#336699">Centered. <a href="mailto:a@example.com">Mail</a></p>
</body></html>`;

const longLink = 'A long link text that goes over more than one line of the page. '.repeat(6);

/** The samples. Each one has a name, an input, and for some the options or the refusal. */
export function pdfuaSamples() {
  const rows = [['Number', 'Text', 'More text']];
  for (let index = 0; index < 160; index += 1) {
    rows.push([String(index), `The text of the row ${index}`, 'More '.repeat(1 + (index % 4))]);
  }
  const headings = [];
  for (let index = 0; index < 120; index += 1) {
    headings.push(h(1 + (index % 3), `Heading ${index}`), 'Text. '.repeat(30));
  }
  return [
    {
      name: 'basic',
      input: {
        title: 'A basic document',
        author: 'The author',
        subject: 'The subject',
        keywords: ['one', 'two'],
        lang: 'en',
        notes: [
          { blocks: ['The first note.'] },
          { blocks: ['The second note, with ', 'two paragraphs.'] },
        ],
        blocks: basic,
      },
    },
    { name: 'empty', input: { title: 'Empty', blocks: [] } },
    {
      name: 'long-table',
      input: {
        title: 'A long table',
        blocks: [h(1, 'A long table'), { kind: 'table', headerRows: 1, rows }],
      },
    },
    { name: 'many-headings', input: { title: 'Headings', blocks: headings } },
    {
      name: 'right-to-left',
      input: {
        title: 'מסמך',
        lang: 'he',
        direction: 'rtl',
        blocks: [
          h(1, 'כותרת ראשית'),
          'זהו טקסט בעברית עם English words ומספרים 123 בתוכו.',
          { kind: 'list', listKind: 'ordered', items: ['ראשון', 'שני'] },
          {
            kind: 'table',
            headerRows: 1,
            rows: [
              ['שם', 'ערך'],
              ['א', '1'],
            ],
          },
          { kind: 'paragraph', style: { direction: 'ltr' }, content: 'English with עברית in it.' },
          'مرحبا بالعالم',
        ],
      },
    },
    { name: 'html', input: readHTML(html) },
    {
      name: 'missing-glyphs',
      input: {
        title: 'Glyphs',
        blocks: [
          h(1, 'Glyphs'),
          'Han 漢字, emoji 😀, and a family 👨‍👩‍👧.',
          { kind: 'code', content: '漢 = 1' },
          {
            kind: 'list',
            items: [
              { marker: { kind: 'text', text: '漢' }, blocks: ['A Han marker'] },
              { marker: { kind: 'text', text: '' }, blocks: ['An empty marker'] },
            ],
          },
        ],
      },
    },
    {
      name: 'odd-characters',
      input: {
        title: 'Lone \uD800 and \uFFFE in a <title> & "more" ]]>',
        author: '<b>& Co</b> \uDFFF',
        keywords: ['k\uD800'],
        blocks: [
          h(1, 'Characters <&> ]]> \uD800'),
          'BOM \uFEFF, FFFE \uFFFE, soft\u00ADhyphen, tab\there, joiner a\u200Db, private \uE000, ' +
            'space\u00A0here, line\u2028separator, null\u0000byte, C1 \u0085 mark.',
          'A surrogate alone \uD800, a replacement \uFFFD, a combining a\u0301 mark, and fi fl ffi.',
          {
            kind: 'paragraph',
            content: [
              {
                kind: 'link',
                url: 'https://example.com/',
                title: 'A \uFFFE title \uE000 \uDC00',
                content: 'link \uFEFF text',
              },
            ],
          },
          { kind: 'image', src: 'a.png', alt: 'Alt \uE000 \uFEFF \uD800 text' },
        ],
      },
    },
    {
      name: 'odd-tables',
      input: {
        title: 'Tables',
        blocks: [
          h(1, 'Tables'),
          {
            kind: 'table',
            headerRows: 1,
            rows: [['A', 'B', 'C'], ['1'], ['1', '2', '3', '4'], []],
          },
          {
            kind: 'table',
            headerRows: 1,
            rows: [
              [{ content: 'A', rowSpan: 5 }, 'B'],
              ['1', '2'],
            ],
          },
          {
            kind: 'table',
            headerRows: 2,
            rows: [
              [{ content: 'Group', colSpan: 2 }, 'C'],
              ['A', 'B', 'C'],
              [{ header: true, content: 'Row' }, '1', '2'],
            ],
          },
          { kind: 'table', headerRows: 3, rows: [['A', 'B']] },
          { kind: 'table', rows: [] },
          { kind: 'table', layout: true, rows: [['Left', 'Right']] },
        ],
      },
    },
    {
      name: 'empty-blocks',
      input: {
        title: 'Empty blocks',
        notes: [{ blocks: [] }],
        blocks: [
          h(1, ''),
          '',
          { kind: 'paragraph', content: [] },
          { kind: 'list', items: [] },
          { kind: 'list', items: ['', { blocks: [] }] },
          { kind: 'table', rows: [['', { blocks: [] }]] },
          {
            kind: 'paragraph',
            content: [{ kind: 'link', url: 'https://example.com', content: '' }],
          },
          { kind: 'figure', blocks: [] },
          { kind: 'figure', blocks: [{ kind: 'caption', content: '' }] },
          { kind: 'quote', blocks: [] },
          { kind: 'code', content: '' },
          { kind: 'pageBreak' },
          { kind: 'pageBreak' },
        ],
      },
    },
    {
      name: 'images-without-a-file',
      options: { resolveImage: () => null },
      input: {
        title: 'Images',
        blocks: [
          h(1, 'Images'),
          { kind: 'image', src: 'gone.png', alt: 'The text of a lost image' },
          { kind: 'image', src: 'gone2.png', alt: '' },
          {
            kind: 'figure',
            blocks: [
              { kind: 'image', src: 'gone3.png', alt: 'Lost in a figure' },
              { kind: 'caption', content: 'Caption' },
            ],
          },
        ],
      },
    },
    {
      name: 'nesting',
      input: {
        title: 'Nesting',
        blocks: [
          h(1, 'Nesting'),
          {
            kind: 'table',
            rows: [[{ blocks: [h(2, 'In a cell'), 'Text.'] }, 'B']],
          },
          {
            kind: 'quote',
            blocks: [
              h(3, 'In a quote'),
              {
                kind: 'list',
                items: [
                  {
                    blocks: [
                      'Item',
                      {
                        kind: 'table',
                        headerRows: 1,
                        rows: [
                          ['H'],
                          [
                            {
                              blocks: [
                                {
                                  kind: 'figure',
                                  blocks: [{ kind: 'image', src: 'a.png', alt: 'Deep image' }],
                                },
                              ],
                            },
                          ],
                        ],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
    },
    {
      name: 'languages',
      input: {
        title: 'Languages',
        lang: 'en-US',
        blocks: [
          h(1, 'Languages'),
          {
            kind: 'paragraph',
            lang: 'de',
            content: ['Ein Satz mit ', { text: 'mots français', lang: 'fr-CA' }, '.'],
          },
          { kind: 'paragraph', lang: 'zh-Hant-TW', content: 'A tag with a script' },
        ],
      },
    },
    {
      name: 'notes',
      input: {
        title: 'Notes',
        notes: [
          {
            blocks: [
              'A note with ',
              {
                kind: 'paragraph',
                content: [{ kind: 'link', url: 'https://example.com', content: 'a link' }],
              },
              { kind: 'list', items: ['a', 'b'] },
              { kind: 'table', rows: [['x', 'y']] },
            ],
          },
          { blocks: ['A note without a reference.'] },
          { blocks: ['Long note. '.repeat(400)] },
        ],
        blocks: [
          h(1, 'Notes'),
          {
            kind: 'paragraph',
            content: [
              'One',
              { kind: 'noteRef', note: 0 },
              ' and the same again',
              { kind: 'noteRef', note: 0 },
              ' and a long one',
              { kind: 'noteRef', note: 2, label: '*' },
              '.',
            ],
          },
          { kind: 'table', rows: [[{ content: ['In a cell', { kind: 'noteRef', note: 0 }] }]] },
        ],
      },
    },
    {
      name: 'contents',
      input: {
        title: 'Contents',
        blocks: [
          h(1, 'Contents'),
          { kind: 'toc' },
          { kind: 'pageBreak' },
          h(1, 'The first part'),
          ...Array.from({ length: 40 }, (_, index) => `Paragraph ${index} of the first part.`),
          h(
            2,
            'A section with a long title that needs more than one line in the table of contents',
          ),
          'Text.',
          h(3, 'A deep section'),
          'Text.',
          h(1, 'The second part \u4E2D\u6587'),
          { kind: 'table', rows: [[{ blocks: [h(2, 'A heading in a cell')] }, 'Text']] },
        ],
      },
    },
    {
      name: 'links',
      input: {
        title: 'Links',
        blocks: [
          h(1, 'Links'),
          {
            kind: 'paragraph',
            content: [
              'Before. ',
              { kind: 'link', url: 'https://example.com/a?b=c&d=(e)', content: longLink },
              ' After.',
            ],
          },
          ...Array.from({ length: 44 }, (_, index) => `Filler line ${index}.`),
          {
            kind: 'paragraph',
            content: [
              { kind: 'link', url: 'https://example.com/page', content: longLink.repeat(3) },
            ],
          },
          {
            kind: 'paragraph',
            content: [
              { kind: 'link', anchor: 'nowhere', content: 'To a missing anchor' },
              ' ',
              {
                kind: 'link',
                url: 'mailto:a@example.com',
                content: [{ text: 'Bold', bold: true }, { kind: 'break' }, 'and a break'],
              },
            ],
          },
          {
            kind: 'heading',
            level: 2,
            content: [{ kind: 'link', url: 'https://example.com', content: 'A link in a heading' }],
          },
        ],
      },
    },
    {
      name: 'fonts-without-a-file',
      input: {
        title: 'Fonts',
        blocks: [
          h(1, 'Fonts'),
          {
            kind: 'paragraph',
            content: [
              { text: 'Times text', family: 'Times' },
              ' ',
              { text: 'Unknown', family: 'NoSuchFont' },
            ],
          },
        ],
      },
    },
    // The inputs that the render must refuse.
    { name: 'refused-no-title', refused: 'the input has no title', input: { blocks: ['Text.'] } },
    {
      name: 'refused-no-alt',
      refused: 'has no alternative text',
      input: { title: 'No text', blocks: [{ kind: 'image', src: 'a.png' }] },
    },
    {
      name: 'refused-heading-skip',
      refused: 'has the level 3 after a heading of level 1',
      input: { title: 'Skip', blocks: [h(1, 'One'), h(3, 'Three')] },
    },
    {
      name: 'refused-first-heading',
      refused: 'the first heading "Two" has the level 2',
      input: { title: 'Start', blocks: [h(2, 'Two')] },
    },
    {
      name: 'refused-standard-font',
      refused: 'the file uses the standard font Helvetica',
      options: { fonts: undefined, font: undefined, codeFont: undefined },
      input: { title: 'Standard', blocks: ['Text.'] },
    },
  ];
}
