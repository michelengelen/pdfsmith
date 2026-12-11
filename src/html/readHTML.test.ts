/**
 * The reader of HTML: the blocks and the look of each element, the white space, the links, the
 * elements that the reader skips, hostile documents, and the render of the result.
 */
import { describe, expect, it } from 'vitest';
import { PDFSmithError } from '../PDFSmithError';
import { checkRenderInput } from '../options';
import { renderPDFBytes } from '../render';
import { flattenElements, makePNG, pageText, readPDF } from '../testing/index';
import { readHTML } from './index';

/** The blocks of a text of HTML. */
function blocks(html: string, options?: Parameters<typeof readHTML>[1]) {
  const input = readHTML(html, options);
  // Each result is a valid input.
  checkRenderInput(input);
  return input.blocks;
}

describe('the text', () => {
  it('reads a paragraph as a text', () => {
    expect(blocks('<p>Hello</p>')).toEqual(['Hello']);
    expect(blocks('Hello')).toEqual(['Hello']);
    expect(blocks('')).toEqual([]);
    expect(blocks('<p></p><p>  </p>')).toEqual([]);
  });

  it('makes one space from white space, and removes it at the edges of a block', () => {
    expect(blocks('<p>  One \n\t two  <b> three </b>  four  </p>')).toEqual([
      { kind: 'paragraph', content: ['One two ', { text: 'three ', bold: true }, 'four'] },
    ]);
    expect(blocks('<p>One<b> </b>two</p>')).toEqual([
      { kind: 'paragraph', content: ['One', { text: ' ', bold: true }, 'two'] },
    ]);
    expect(blocks('<p>One <b></b> two <i> </i></p>')).toEqual(['One two']);
    // A space that does not break stays.
    expect(blocks('<p>&nbsp;</p>')).toEqual([' ']);
  });

  it('reads a line break, and gives no line for a break at the end', () => {
    expect(blocks('<p>One <br> two<br></p>')).toEqual([
      { kind: 'paragraph', content: ['One', { kind: 'break' }, 'two'] },
    ]);
    // An empty line of an editor.
    expect(blocks('<p>One</p><p><br></p><p>Two</p>')).toEqual([
      'One',
      { kind: 'paragraph', content: [] },
      'Two',
    ]);
  });

  it('reads the text around blocks as paragraphs', () => {
    expect(blocks('<div>One<p>Two</p>Three <span>and</span> more<div>Four</div></div>')).toEqual([
      'One',
      'Two',
      'Three and more',
      'Four',
    ]);
  });

  it('reads the look of the elements', () => {
    expect(
      blocks(
        '<p><strong>a</strong><em>b</em><u>c</u><s>d</s><code>e</code><sup>f</sup><sub>g</sub>' +
          '<mark>h</mark><b><i>j</i></b><q>k</q></p>',
      ),
    ).toEqual([
      {
        kind: 'paragraph',
        content: [
          { text: 'a', bold: true },
          { text: 'b', italic: true },
          { text: 'c', underline: true },
          { text: 'd', strike: true },
          { text: 'e', code: true },
          { text: 'f', verticalAlign: 'superscript' },
          { text: 'g', verticalAlign: 'subscript' },
          { text: 'h', highlight: '#FFFF00' },
          { text: 'j', bold: true, italic: true },
          '“k”',
        ],
      },
    ]);
  });

  it('reads the look of a style attribute', () => {
    expect(
      blocks(
        '<p>a<span style="color: red; font-weight: 700; FONT-STYLE: italic">b</span>' +
          '<span style="background-color: rgb(0 128 0 / 50%); text-decoration: underline line-through">c</span>' +
          '<b><span style="font-weight: normal; font-size: 16px">d</span></b>' +
          '<span style="font-size: 150%; color: #0af !important">e</span>' +
          '<u><span style="text-decoration: none">f</span></u></p>',
      ),
    ).toEqual([
      {
        kind: 'paragraph',
        content: [
          'a',
          { text: 'b', bold: true, italic: true, color: '#FF0000' },
          { text: 'c', underline: true, strike: true, highlight: '#80C080' },
          { text: 'd', bold: false, size: 12 },
          { text: 'e', color: '#00AAFF', size: 16.5 },
          { text: 'f', underline: false, strike: false },
        ],
      },
    ]);
  });

  it('gives one size of all the text to the block', () => {
    expect(blocks('<p style="font-size: 20pt">Large <b>text</b></p>')).toEqual([
      { kind: 'paragraph', content: ['Large ', { text: 'text', bold: true }], style: { size: 20 } },
    ]);
    expect(blocks('<div style="font-size: 2em"><h2>Title</h2><small>s</small></div>')).toEqual([
      { kind: 'heading', level: 2, content: 'Title', style: { size: 36 } },
      { kind: 'paragraph', content: 's', style: { size: 22 / 1.2 } },
    ]);
  });
});

describe('the blocks', () => {
  it('reads the headings', () => {
    expect(blocks('<h1>One</h1><h3>Three <em>x</em></h3><h6>Six</h6>')).toEqual([
      { kind: 'heading', level: 1, content: 'One' },
      { kind: 'heading', level: 3, content: ['Three ', { text: 'x', italic: true }] },
      { kind: 'heading', level: 6, content: 'Six' },
    ]);
  });

  it('reads the title, the language, and the direction of the document', () => {
    const input = readHTML(
      '<!doctype html><html lang="ar" dir="rtl"><head><title> A \n title </title></head>' +
        '<body><p>One</p><p lang="en" dir="ltr">Two <span lang="fr">trois</span></p></body></html>',
    );
    expect(input).toEqual({
      title: 'A title',
      lang: 'ar',
      direction: 'rtl',
      blocks: [
        'One',
        {
          kind: 'paragraph',
          content: ['Two ', { text: 'trois', lang: 'fr' }],
          style: { direction: 'ltr' },
          lang: 'en',
        },
      ],
    });
    expect(
      readHTML(
        '<head><meta name="Author" content=" Ada  Lovelace "><meta name="description" content="A text">' +
          '<meta name="keywords" content="a, b"><meta name="viewport" content="x"><meta name="author" content="Other">',
      ),
    ).toEqual({ author: 'Ada Lovelace', subject: 'A text', keywords: 'a, b', blocks: [] });
    expect(readHTML('<p>One</p>')).toEqual({ blocks: ['One'] });
    expect(readHTML('<html lang="not a tag"><p>One</p>')).toEqual({ blocks: ['One'] });
  });

  it('reads the style of a block', () => {
    expect(
      blocks(
        '<p style="text-align: center; line-height: 1.8; margin: 0; margin-top: 12pt; margin-bottom: 16px">a</p>' +
          '<div align="right" style="margin-left: 20px"><p>b</p><p style="text-align: justify; line-height: 200%">c</p></div>',
      ),
    ).toEqual([
      {
        kind: 'paragraph',
        content: 'a',
        style: { align: 'center', lineHeight: 1.8, spaceBefore: 12, spaceAfter: 12 },
      },
      { kind: 'paragraph', content: 'b', style: { align: 'right', indent: 15 } },
      { kind: 'paragraph', content: 'c', style: { align: 'justify', lineHeight: 2, indent: 15 } },
    ]);
  });

  it('reads the lists', () => {
    expect(blocks('<ul><li>One</li><li>Two <b>b</b></li><li><p>P</p><p>Q</p></li></ul>')).toEqual([
      {
        kind: 'list',
        items: [
          'One',
          [{ kind: 'paragraph', content: ['Two ', { text: 'b', bold: true }] }],
          ['P', 'Q'],
        ],
      },
    ]);
    expect(blocks('<ol start="4"><li>Four</li><li>Five</li></ol>')).toEqual([
      { kind: 'list', listKind: 'ordered', start: 4, items: ['Four', 'Five'] },
    ]);
    expect(blocks('<ol type="a"><li>x</li><li value="27">y</li><li>z</li></ol>')).toEqual([
      {
        kind: 'list',
        listKind: 'ordered',
        numbering: 'LowerAlpha',
        items: [
          { blocks: ['x'], marker: { kind: 'text', text: 'a.' } },
          { blocks: ['y'], marker: { kind: 'text', text: 'aa.' } },
          { blocks: ['z'], marker: { kind: 'text', text: 'ab.' } },
        ],
      },
    ]);
    expect(
      blocks('<ol type="I" reversed><li>x</li><li>y</li><li>z</li><li>w</li></ol>'),
    ).toMatchObject([
      {
        numbering: 'UpperRoman',
        items: [
          { marker: { text: 'IV.' } },
          { marker: { text: 'III.' } },
          { marker: { text: 'II.' } },
          { marker: { text: 'I.' } },
        ],
      },
    ]);
    expect(blocks('<ul style="list-style-type: square"><li>x</li></ul>')).toEqual([
      { kind: 'list', numbering: 'Square', items: [{ blocks: ['x'], marker: { kind: 'square' } }] },
    ]);
  });

  it('reads a list in an item, and content of a list outside an item', () => {
    expect(blocks('<ul><li>One<ul><li>In</li></ul>after</li></ul>')).toEqual([
      { kind: 'list', items: [['One', { kind: 'list', items: ['In'] }, 'after']] },
    ]);
    expect(blocks('<ul>stray <b>text</b><li>One</li></ul>')).toEqual([
      {
        kind: 'list',
        items: [[{ kind: 'paragraph', content: ['stray ', { text: 'text', bold: true }] }], 'One'],
      },
    ]);
    expect(blocks('<ul></ul><ol> </ol>')).toEqual([]);
  });

  it('reads a task list', () => {
    expect(
      blocks(
        '<ul><li><input type="checkbox" checked disabled> Done</li>' +
          '<li><p><input type="checkbox"> Open</p></li><li>Other</li></ul>',
      ),
    ).toEqual([
      {
        kind: 'list',
        listKind: 'task',
        items: [
          { blocks: ['Done'], checked: true },
          { blocks: ['Open'], checked: false },
          { blocks: ['Other'], marker: { kind: 'disc' } },
        ],
      },
    ]);
  });

  it('reads a table', () => {
    expect(
      blocks(
        '<table><caption>Numbers <i>x</i></caption><colgroup><col width="120"><col span="2"></colgroup>' +
          '<thead><tr><th>Name</th><th colspan="2" align="left">Value</th></tr></thead>' +
          '<tbody><tr bgcolor="#eee"><td rowspan="2" valign="top">a</td><td style="text-align: right; background: #fff">1</td><td><p>b</p><p>c</p></td></tr>' +
          '<tr><th>row</th><td></td></tr></tbody>' +
          '<tfoot><tr><td colspan="3">Sum</td></tr></tfoot></table>',
      ),
    ).toEqual([
      {
        kind: 'table',
        headerRows: 1,
        columnWidths: [90, null, null],
        caption: { kind: 'caption', content: ['Numbers ', { text: 'x', italic: true }] },
        rows: [
          [
            { content: [{ text: 'Name', bold: true }], verticalAlign: 'middle', align: 'center' },
            {
              content: [{ text: 'Value', bold: true }],
              colSpan: 2,
              verticalAlign: 'middle',
              align: 'left',
            },
          ],
          [
            { content: 'a', rowSpan: 2, background: '#EEEEEE', verticalAlign: 'top' },
            { content: '1', background: '#FFFFFF', verticalAlign: 'middle', align: 'right' },
            { blocks: ['b', 'c'], background: '#EEEEEE', verticalAlign: 'middle' },
          ],
          [
            {
              content: [{ text: 'row', bold: true }],
              header: true,
              verticalAlign: 'middle',
              align: 'center',
            },
            { content: '', verticalAlign: 'middle' },
          ],
          [{ content: 'Sum', colSpan: 3, verticalAlign: 'middle' }],
        ],
      },
    ]);
  });

  it('reads the lines and the padding of a table', () => {
    expect(blocks('<table border="0" cellpadding="4"><tr><td>a</td></tr></table>')).toMatchObject([
      { style: { border: null, borderWidth: 0, paddingX: 3, paddingY: 3 } },
    ]);
    expect(blocks('<table><tr><td>a</td></tr></table>')).toEqual([
      { kind: 'table', rows: [[{ content: 'a', verticalAlign: 'middle' }]] },
    ]);
    expect(blocks('<table></table>')).toEqual([]);
  });

  it('reads an image and a figure', () => {
    expect(
      blocks(
        '<p>Before <img src="a.png" alt=" A chart " width="200" height="100"> after</p>' +
          '<img src="b.png" style="width: 50%">' +
          '<div style="text-align: center"><img src="c.png" width="1in"></div>',
      ),
    ).toEqual([
      'Before',
      { kind: 'image', src: 'a.png', alt: 'A chart', width: 150, height: 75 },
      'after',
      { kind: 'image', src: 'b.png', width: '50%' },
      { kind: 'image', src: 'c.png', width: 72, align: 'center' },
    ]);
    expect(
      blocks(
        '<figure><picture><source srcset="x.webp"><img src="a.png" alt="A"></picture><figcaption>The <b>chart</b></figcaption></figure>',
      ),
    ).toEqual([
      {
        kind: 'figure',
        blocks: [
          { kind: 'image', src: 'a.png', alt: 'A' },
          { kind: 'caption', content: ['The ', { text: 'chart', bold: true }] },
        ],
      },
    ]);
    // An empty alternative text marks an image that only decorates the page.
    expect(blocks('<img src="a.png" alt=""><img src="b.png">')).toEqual([
      { kind: 'image', src: 'a.png', alt: '' },
      { kind: 'image', src: 'b.png' },
    ]);
    // A figure without one image is its blocks.
    expect(blocks('<figure><pre>code</pre><figcaption>Listing</figcaption></figure>')).toEqual([
      { kind: 'code', content: 'code' },
      { kind: 'paragraph', content: 'Listing' },
    ]);
  });

  it('resolves the address of an image and of a link with the address of the document', () => {
    const html =
      '<p><a href="../b.html#x">b</a><a href="c">c</a></p><img src="img/a.png"><img src="data:image/png;base64,AAAA">';
    expect(blocks(html, { baseURL: 'https://example.com/docs/a.html' })).toEqual([
      {
        kind: 'paragraph',
        content: [
          { kind: 'link', url: 'https://example.com/b.html#x', content: 'b' },
          { kind: 'link', url: 'https://example.com/docs/c', content: 'c' },
        ],
      },
      { kind: 'image', src: 'https://example.com/docs/img/a.png' },
      { kind: 'image', src: 'data:image/png;base64,AAAA' },
    ]);
    expect(blocks(html)).toEqual([
      'bc',
      { kind: 'image', src: 'img/a.png' },
      { kind: 'image', src: 'data:image/png;base64,AAAA' },
    ]);
    expect(blocks(`<base href="https://example.org/x/">${html}`)).toMatchObject([
      { content: [{ url: 'https://example.org/b.html#x' }, { url: 'https://example.org/x/c' }] },
      { src: 'https://example.org/x/img/a.png' },
      {},
    ]);
  });

  it('reads a quote, a rule, and a code block', () => {
    expect(blocks('<blockquote>One<p>Two</p><blockquote>In</blockquote></blockquote><hr>')).toEqual(
      [
        { kind: 'quote', blocks: ['One', 'Two', { kind: 'quote', blocks: ['In'] }] },
        { kind: 'rule' },
      ],
    );
    expect(
      blocks(
        '<pre>\n<code class="language-js">let  a = 1;\n\tlet <span style="color:#a00">b</span>;\n</code></pre>',
      ),
    ).toEqual([
      {
        kind: 'code',
        content: ['let  a = 1;\n\tlet ', { text: 'b', color: '#AA0000' }, ';'],
      },
    ]);
    expect(blocks('<p style="white-space: pre-wrap">a  b\n c</p>')).toEqual(['a  b\n c']);
  });

  it('reads a description list and a details element', () => {
    expect(blocks('<dl><dt>Term</dt><dd>The <i>text</i><p>More</p></dd></dl>')).toEqual([
      { kind: 'paragraph', content: [{ text: 'Term', bold: true }], style: { keepWithNext: true } },
      {
        kind: 'group',
        style: { indent: 30 },
        blocks: [{ kind: 'paragraph', content: ['The ', { text: 'text', italic: true }] }, 'More'],
      },
    ]);
    expect(blocks('<details><summary>Sum</summary>Text</details>')).toEqual([
      { kind: 'paragraph', content: [{ text: 'Sum', bold: true }] },
      'Text',
    ]);
  });

  it('reads a page break', () => {
    expect(
      blocks(
        '<h1 style="break-before: page">One</h1><p style="page-break-after: always">a</p>' +
          '<div style="page-break-before: always">b</div><p style="break-after: page">c</p>',
      ),
    ).toEqual([
      { kind: 'heading', level: 1, content: 'One' },
      'a',
      { kind: 'pageBreak' },
      { kind: 'pageBreak' },
      'b',
      'c',
    ]);
  });
});

describe('the links', () => {
  it('reads a link with its title, and the look of its text', () => {
    expect(
      blocks(
        '<p>See <a href="https://example.com/a?b=1" title=" The page ">the <b>page</b><br>here</a>.' +
          '<a href="mailto:a@example.com" style="text-decoration: none; color: black">mail</a></p>',
      ),
    ).toEqual([
      {
        kind: 'paragraph',
        content: [
          'See ',
          {
            kind: 'link',
            url: 'https://example.com/a?b=1',
            title: 'The page',
            content: ['the ', { text: 'page', bold: true }, { kind: 'break' }, 'here'],
          },
          '.',
          {
            kind: 'link',
            url: 'mailto:a@example.com',
            content: [{ text: 'mail', underline: false, strike: false, color: '#000000' }],
          },
        ],
      },
    ]);
  });

  it('gives a link that a file cannot have no link', () => {
    const script = 'javascript:alert(1)';
    expect(
      blocks(
        `<p><a href="${script}">a</a><a href="  JAVASCRIPT:x">b</a><a href="file:///etc/passwd">c</a>` +
          `<a href="/relative">d</a><a href="">e</a><a>f</a><a href="https://${'x'.repeat(3000)}.example">g</a></p>`,
      ),
    ).toEqual(['abcdefg']);
  });

  it('makes an anchor for an id that a link goes to', () => {
    expect(
      blocks(
        '<p><a href="#part%201">To the part</a> <a href="#inline">in</a> <a href="#none">none</a></p>' +
          '<h2 id="part 1">Part</h2><p id="unused">Text <span id="inline">here</span></p>' +
          '<a name="inline"></a><table id="t"><tr><td>cell</td></tr></table><p><a href="#t">t</a></p>',
      ),
    ).toEqual([
      {
        kind: 'paragraph',
        content: [
          { kind: 'link', anchor: 'part 1', content: 'To the part' },
          ' ',
          { kind: 'link', anchor: 'inline', content: 'in' },
          ' none',
        ],
      },
      { kind: 'heading', level: 2, content: 'Part', anchors: ['part 1'] },
      { kind: 'paragraph', content: ['Text ', { kind: 'anchor', name: 'inline' }, 'here'] },
      {
        kind: 'table',
        rows: [
          [
            {
              blocks: [{ kind: 'paragraph', content: 'cell', anchors: ['t'] }],
              verticalAlign: 'middle',
            },
          ],
        ],
      },
      { kind: 'paragraph', content: [{ kind: 'link', anchor: 't', content: 't' }] },
    ]);
  });
});

describe('the content that the reader skips', () => {
  it('skips scripts, styles, forms, and embedded content, and names them', () => {
    const skipped: string[] = [];
    expect(
      blocks(
        '<head><style>p { color: red }</style><script>x</script></head>' +
          '<p>a<script>alert(1)</script><style>b{}</style><svg><text>s</text></svg><iframe src="x"></iframe>' +
          '<input value="v"><select><option>o</option></select><textarea>t</textarea><video>v</video>' +
          '<img alt="no address"><template><p>t</p></template><button>b</button>c</p>',
        { onSkip: (tagName) => skipped.push(tagName) },
      ),
    ).toEqual(['abc']);
    expect(skipped).toEqual([
      'style',
      'style',
      'svg',
      'iframe',
      'input',
      'select',
      'textarea',
      'video',
      'img',
    ]);
    skipped.length = 0;
    blocks(
      '<html><head><link rel="stylesheet" href="a.css"><link rel="icon" href="i.png"></head>',
      {
        onSkip: (tagName) => skipped.push(tagName),
      },
    );
    expect(skipped).toEqual(['style']);
  });

  it('skips hidden content, and reads the content of noscript', () => {
    expect(
      blocks(
        '<p hidden>a</p><div style="display: none"><p>b</p></div><span style="visibility:hidden">c</span>' +
          '<noscript><p>d</p></noscript><!-- e --><p>f<!-- g --></p>',
      ),
    ).toEqual(['d', 'f']);
  });
});

describe('the options', () => {
  it('throws for a wrong argument', () => {
    expect(() => readHTML(7 as never)).toThrow(PDFSmithError);
    expect(() => readHTML(7 as never)).toThrow('The first argument of `readHTML` is not a text');
    expect(() => readHTML('', null as never)).toThrow(
      'The options of `readHTML` are not an object',
    );
    expect(() => readHTML('', { baseURL: '/docs' })).toThrow(
      '`baseURL` of `readHTML` is not an absolute URL',
    );
    expect(() => readHTML('', { onSkip: 1 as never })).toThrow(
      '`onSkip` of `readHTML` is not a function',
    );
  });
});

describe('hostile documents', () => {
  it('reads 100,000 elements in each other without a stack overflow', () => {
    const depth = 100000;
    const result = blocks(`${'<div>'.repeat(depth)}deep${'</div>'.repeat(depth)}`);
    expect(result).toEqual(['deep']);
    expect(blocks(`<p>${'<b>'.repeat(depth)}deep`)).toMatchObject([{ kind: 'paragraph' }]);
  });

  it('reads lists, quotes, and tables that are 1,000 levels deep', () => {
    const depth = 1000;
    for (const [open, close] of [
      ['<ul><li>', '</li></ul>'],
      ['<blockquote>', '</blockquote>'],
      ['<table><tr><td>', '</td></tr></table>'],
      ['<figure>', '</figure>'],
      ['<dl><dd>', '</dd></dl>'],
    ]) {
      const result = blocks(`${open.repeat(depth)}deep${close.repeat(depth)}`);
      expect(JSON.stringify(result)).toContain('deep');
    }
  });

  it('reads a document with wrong values', () => {
    expect(
      blocks(
        '<table><colgroup><col span="99999999" width="1e9px"><tr><td colspan="999999" rowspan="-4">a</td>' +
          `${'<td>x</td>'.repeat(1200)}</tr></table>` +
          '<ol start="99999999999999999999"><li value="-5">a</li></ol>' +
          '<img src="a.png" width="999999999999" height="-4"><img src="b.png" width="999999%">' +
          '<p style="font-size: 999999999px; line-height: 0; margin-left: 999999999px; margin-top: -4px">a</p>' +
          `<p lang="${'a'.repeat(100)}" id="${'i'.repeat(500)}"><a href="#${'i'.repeat(500)}">a</a></p>` +
          `<p style="${'color: red;'.repeat(5000)}">a</p>`,
      ),
    ).toMatchObject([
      { kind: 'table' },
      { kind: 'list', items: [{ marker: { kind: 'text', text: '-5.' } }] },
      { kind: 'image', width: 14400 },
      { kind: 'image', width: '100%' },
      { kind: 'paragraph', style: { size: 1000, indent: 14400, spaceBefore: 0 } },
      'a',
      'a',
    ]);
  });

  it('reads random documents, and each result is a valid input', () => {
    // A random number generator with a seed (mulberry32), so a failure can run again.
    let state = 20261210;
    const next = () => {
      state = (state + 0x6d2b79f5) | 0; // eslint-disable-line no-bitwise -- The generator works on 32 bits.
      let value = Math.imul(state ^ (state >>> 15), 1 | state); // eslint-disable-line no-bitwise -- See above.
      value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value; // eslint-disable-line no-bitwise -- See above.
      return ((value ^ (value >>> 14)) >>> 0) / 4294967296; // eslint-disable-line no-bitwise -- See above.
    };
    const pick = <Value>(values: readonly Value[]): Value =>
      values[Math.floor(next() * values.length)];
    const tags = [
      'p',
      'div',
      'span',
      'b',
      'i',
      'a',
      'ul',
      'ol',
      'li',
      'table',
      'tr',
      'td',
      'th',
      'thead',
      'caption',
      'h1',
      'h4',
      'pre',
      'code',
      'blockquote',
      'figure',
      'figcaption',
      'img',
      'br',
      'hr',
      'dl',
      'dt',
      'dd',
      'input',
      'svg',
      'style',
      'q',
      'small',
      'details',
      'summary',
      'col',
      'colgroup',
      'picture',
      'template',
      'body',
      'html',
      'head',
      'title',
    ];
    const attributes = [
      'id="x"',
      'href="#x"',
      'href="https://example.com"',
      'href="a b"',
      'src="a.png"',
      'src=""',
      'style="color: red; font-size: 300%"',
      'style="display: none"',
      'style="text-align: end; line-height: 3; margin-left: 4em"',
      'style="break-before: page; font-size: 0"',
      'style=";;:;(;"',
      'colspan="3"',
      'rowspan="0"',
      'start="-3"',
      'type="i"',
      'reversed',
      'value="7"',
      'type="checkbox"',
      'checked',
      'hidden',
      'lang="de"',
      'dir="rtl"',
      'align="center"',
      'width="50%"',
      'width="40"',
      'bgcolor="red"',
      'border="0"',
      'name="x"',
      'title="t"',
    ];
    const texts = ['text', ' ', '\n', '&amp;', '&nbsp;', '<', '>', '&#0;', '\u0000', 'a  b', '‮'];
    for (let round = 0; round < 1500; round += 1) {
      let html = '';
      const size = 1 + Math.floor(next() * 40);
      for (let index = 0; index < size; index += 1) {
        const choice = next();
        if (choice < 0.45) {
          html += `<${pick(tags)}${next() < 0.6 ? ` ${pick(attributes)}` : ''}${next() < 0.2 ? ` ${pick(attributes)}` : ''}>`;
        } else if (choice < 0.7) {
          html += `</${pick(tags)}>`;
        } else {
          html += pick(texts);
        }
      }
      let input;
      try {
        input = readHTML(html, next() < 0.3 ? { baseURL: 'https://example.com/a/' } : undefined);
        checkRenderInput(input);
      } catch (error) {
        throw new Error(`Round ${round}: ${String(error)}\n${html}`, { cause: error });
      }
    }
  });
});

describe('a render of the result', () => {
  it('makes a tagged file from a document', async () => {
    const input = readHTML(
      '<html lang="en"><head><title>Report</title></head><body><h1>Report</h1>' +
        '<p>A paragraph with <strong>bold</strong> text and <a href="https://example.com">a link</a>.</p>' +
        '<ul><li>One</li><li>Two</li></ul><ol><li>First</li></ol>' +
        '<table><thead><tr><th>Name</th><th>Value</th></tr></thead><tbody><tr><td>a</td><td>1</td></tr></tbody></table>' +
        '<blockquote><p>A quote.</p></blockquote><pre><code>let a = 1;</code></pre>' +
        '<figure><img src="chart.png" alt="The chart"><figcaption>A chart</figcaption></figure>' +
        '<p><a href="#end">To the end</a></p><h2 id="end">The end</h2></body></html>',
    );
    const file = await readPDF(
      await renderPDFBytes(input, { resolveImage: () => makePNG(20, 10) }),
    );
    expect(file.title).toBe('Report');
    expect(file.lang).toBe('en');
    expect(pageText(file.pages[0])).toContain('A paragraph with bold text and a link.');
    expect(file.pages[0].images.length).toBe(1);
    expect(file.outline.map((entry) => entry.title)).toEqual(['Report']);
    expect(file.destinations.size).toBeGreaterThan(0);
    const types = flattenElements(file.structure!).map(({ element }) => element.type);
    expect(types).toEqual(
      expect.arrayContaining([
        'H1',
        'H2',
        'P',
        'Link',
        'L',
        'LI',
        'Table',
        'TH',
        'TD',
        'BlockQuote',
        'Code',
        'Figure',
        'Caption',
      ]),
    );
  });
});
