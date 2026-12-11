// The content of the comparison: one report as plain data. Each library gets the same content.
// The text comes from a fixed list of words and a fixed sequence, so each run has the same bytes.

const WORDS = (
  'the report shows a steady growth in each region and the team expects that the trend continues ' +
  'through the next quarter while costs stay below the plan because the new process removes two ' +
  'manual steps from the review of each order and customers get an answer on the same day'
).split(' ');

/** A sequence of numbers from a seed. It is the same on each machine. */
function sequence(seed) {
  let state = seed;
  return () => {
    // eslint-disable-next-line no-bitwise -- The shift makes the state a 32-bit number.
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function words(next, count) {
  const result = [];
  for (let index = 0; index < count; index += 1) {
    result.push(WORDS[Math.floor(next() * WORDS.length)]);
  }
  return result.join(' ');
}

function sentence(next, count) {
  const text = words(next, count);
  return `${text[0].toUpperCase()}${text.slice(1)}.`;
}

/**
 * A report with `sections` sections. A section has a heading, four paragraphs with bold text,
 * italic text, and a link, a list of three items, and a table of twelve rows and four columns.
 */
export function makeReport(sections) {
  const next = sequence(42);
  const result = [];
  for (let index = 0; index < sections; index += 1) {
    const paragraphs = [];
    for (let paragraph = 0; paragraph < 4; paragraph += 1) {
      paragraphs.push([
        { text: `${sentence(next, 28)} ` },
        { text: words(next, 4), bold: true },
        { text: ` ${words(next, 18)} ` },
        { text: words(next, 3), italic: true },
        { text: ` ${words(next, 12)} ` },
        { text: words(next, 2), link: 'https://example.com/report' },
        { text: ` ${sentence(next, 16)}` },
      ]);
    }
    const rows = [];
    for (let row = 0; row < 12; row += 1) {
      rows.push([
        `Region ${row + 1}`,
        words(next, 3),
        String(Math.floor(next() * 9000) + 1000),
        `${Math.floor(next() * 100)}%`,
      ]);
    }
    result.push({
      heading: `${index + 1}. ${sentence(next, 5)}`,
      paragraphs,
      list: [sentence(next, 9), sentence(next, 11), sentence(next, 7)],
      table: { head: ['Region', 'Owner', 'Orders', 'Share'], rows },
    });
  }
  return { title: 'Quarterly report', sections: result };
}

/**
 * A short report with text in more languages, for the check of the text in the file. The font
 * Roboto has a glyph for each character. The standard fonts do not, so this report also shows
 * what a library does with a character that its font does not have.
 */
export function makeInternationalReport() {
  const lines = [
    ['French', 'Le café de la gare ouvre à huit heures, près de l’hôtel où dîne la reine.'],
    ['German', 'Größere Städte prüfen ähnliche Maßnahmen für öffentliche Straßen.'],
    ['Polish', 'Zażółć gęślą jaźń, a potem jedź do Łodzi.'],
    ['Czech', 'Příliš žluťoučký kůň úpěl ďábelské ódy.'],
    ['Turkish', 'İstanbul ışığı, gölgeyi ve çayı sever.'],
    ['Vietnamese', 'Việt Nam có nhiều thành phố đẹp và những dòng sông rộng.'],
    ['Greek', 'Η γρήγορη αλεπού πηδά πάνω από το τεμπέλικο σκυλί.'],
    ['Russian', 'Быстрая лиса прыгает через ленивую собаку каждое утро.'],
    ['Ukrainian', 'Їжак їсть яблука, а ґава сидить на гілці.'],
    [
      'Punctuation',
      '“Quoted text” — with a dash, an ellipsis… and a price of €1250, £80, or ¥900.',
    ],
    ['Ligatures', 'The office staff affirmed the final offer of fifty fluffy waffles.'],
    // The accents of this line are separate characters (the decomposed form of Unicode).
    ['Decomposed', 'Un café crème et un thé à la même table.'],
  ];
  const paragraphs = lines.map(([name, text]) => {
    const words = text.split(' ');
    const third = Math.ceil(words.length / 3);
    return [
      { text: `${name}: `, bold: true },
      { text: `${words.slice(0, third).join(' ')} ` },
      { text: words.slice(third, 2 * third).join(' '), italic: true },
      { text: ` ${words.slice(2 * third).join(' ')}` },
    ];
  });
  return {
    title: 'Übersicht · Résumé · Обзор',
    sections: [
      {
        heading: '1. Languages — Sprachen — Γλώσσες',
        paragraphs,
        list: ['Größe und Maß', 'Цена и срок', 'Τιμή και χρόνος'],
        table: {
          head: ['City', 'Місто', 'Πόλη', 'Price'],
          rows: [
            ['Łódź', 'Лодзь', 'Λοτζ', '€1250'],
            ['Kraków', 'Краків', 'Κρακοβία', '£80'],
            ['München', 'Мюнхен', 'Μόναχο', '¥900'],
          ],
        },
      },
    ],
  };
}

/** The words of a report in their reading order, in the composed form of Unicode. */
export function wordsOfReport(report) {
  const texts = [report.title];
  for (const section of report.sections) {
    texts.push(section.heading);
    for (const parts of section.paragraphs) {
      texts.push(parts.map((part) => part.text).join(''));
    }
    texts.push(...section.list, ...section.table.head, ...section.table.rows.flat());
  }
  return texts.join(' ').normalize('NFC').split(/\s+/).filter(Boolean);
}
