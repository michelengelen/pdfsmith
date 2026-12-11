// The input of pdfsmith for the report of the comparison.

/** The blocks of the report. Each missing value takes the default of pdfsmith. */
export function pdfsmithBlocks(report) {
  const inline = (part) =>
    part.link === undefined
      ? { text: part.text, bold: part.bold === true, italic: part.italic === true }
      : { kind: 'link', url: part.link, content: [{ text: part.text, color: '#0B57D0' }] };
  const cell = (value) => ({ content: [{ text: value, size: 10 }] });
  const blocks = [
    { kind: 'heading', level: 1, content: report.title, style: { size: 22, spaceBefore: 0 } },
  ];
  for (const section of report.sections) {
    blocks.push({
      kind: 'heading',
      level: 2,
      content: section.heading,
      style: { size: 16, spaceBefore: 8, spaceAfter: 8 },
    });
    for (const parts of section.paragraphs) {
      blocks.push({ kind: 'paragraph', content: parts.map(inline) });
    }
    blocks.push({ kind: 'list', items: section.list });
    blocks.push({
      kind: 'table',
      headerRows: 1,
      style: { spaceBefore: 4, spaceAfter: 12, paddingX: 4 },
      rows: [
        section.table.head.map((value) => ({ ...cell(value), background: '#EEEEEE' })),
        ...section.table.rows.map((row) => row.map(cell)),
      ],
    });
  }
  return blocks;
}
